// node e2e/client-network.mjs <production client> [report directory]
import assert from "node:assert/strict";
import { once } from "node:events";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { withProductionCli } from "../tests/production-cli.mjs";
import { chooseModel, connectModel, modelFixture, prepareConversation } from "./ai-model-fixture.mjs";
import { openFixtureChat, seedWorkspace, viewport } from "./web-workspace.mjs";

const [, , target, output = "test-results/p4-1/demo"] = process.argv;
const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-browser-recovery-")));
mkdirSync(output, { recursive: true });
const out = mkdtempSync(join(output, "run-"));
console.log(out);
const log = createWriteStream(join(out, "server.log"));
const report = { target, calls: [], errors: [], events: [], unprefixed: [], checks: [] };
const fixture = modelFixture(report);
const prefix = "/probe";
const agentEvents = "/api/agent/platform/events";

// The browser sees one origin. The proxy can cut a specific in-flight stream
// without stopping the model, closing the real session, or forging a reply.
async function withProxy(base, run) {
  const streams = new Map();
  const proxy = createServer((req, res) => {
    const path = req.url.startsWith(prefix + "/api/") ? req.url.slice(prefix.length) : req.url;
    const name = path.split("?")[0];
    if (req.url.startsWith("/api/")) report.unprefixed.push(name);
    const upstream = request(base + path, { method: req.method, headers: req.headers }, response => {
      res.writeHead(response.statusCode, response.headers);
      if (name === agentEvents || name === "/api/prompt-optimization") {
        streams.set(name, res);
        res.once("close", () => { if (streams.get(name) === res) streams.delete(name); });
      }
      response.on("error", () => res.destroy()).pipe(res);
    });
    upstream.on("error", () => res.destroy());
    res.on("close", () => { if (!res.writableFinished) upstream.destroy(); });
    req.pipe(upstream);
  });
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  try {
    await run("http://127.0.0.1:" + proxy.address().port, name => {
      const response = streams.get(name);
      assert.ok(response, "No active stream for " + name);
      response.destroy();
    });
  } finally {
    proxy.close();
    proxy.closeAllConnections();
  }
}

async function until(check, description) {
  for (const end = Date.now() + 18000; Date.now() < end; await delay(50)) {
    if (await check()) return;
  }
  assert.fail(description);
}

async function exercise(page, base, drop) {
  page.setDefaultTimeout(20000);
  page.on("pageerror", err => report.errors.push(err.message));
  await chooseModel(page);
  await page.addInitScript(({ prefix, agentEvents }) => {
    window.piWebApiPrefix = prefix;
    window.received = [];
    window.EventSource = class extends EventSource {
      constructor(url, options) {
        super(url, options);
        if (!String(url).startsWith(prefix + agentEvents)) return;
        this.addEventListener("message", event => {
          const { type, toolCallId } = JSON.parse(event.data);
          window.received.push([type, toolCallId]);
        });
      }
    };
  }, { prefix, agentEvents });
  const screenshot = name => page.screenshot({ path: join(out, name + ".png") });
  const editor = await openFixtureChat(page, base);
  const stop = page.getByRole("button", { name: "Stop", exact: true });
  const post = async text => {
    await editor.fill(text);
    await page.getByRole("button", { name: "Send", exact: true }).click();
  };
  const transcript = page.locator(".transcript-rows");
  const entry = text => transcript.getByText(text, { exact: true });
  const project = join(home, "project");
  const execution = join(project, "executions");
  const journal = () => readFileSync(join(home, "agent/sessions/demo/2026-08-23T00-00-00-000Z_platform.jsonl"), "utf8")
    .trim().split("\n").map(line => JSON.parse(line).message).filter(Boolean);

  fixture.reply("Confirmed turn");
  await post("Check ordinary delivery");
  await entry("Confirmed turn").waitFor();
  await stop.waitFor({ state: "hidden" });
  assert.equal(await entry("Check ordinary delivery").count(), 1);
  report.checks.push("send");
  await screenshot("sent");

  const finish = fixture.reply("Streaming until stopped", true);
  try {
    await post("Please stop this turn");
    await until(() => report.calls.length === 2, "No active turn to stop");
    await stop.click();
    await stop.waitFor({ state: "hidden" });
    await until(() => journal().some(row => row.stopReason === "aborted"), "Stop not recorded");
    await screenshot("stopped");
    report.checks.push("stop");
  } finally {
    finish();
  }

  // A controlled local shell tool waits for an explicit release. The command
  // runs only in the disposable project and produces one durable execution row.
  writeFileSync(join(project, "once.sh"), [
    "echo started >> executions",
    "echo 'Local tool waiting'",
    "for i in {1..450}; do",
    "  if test -f release; then echo 'Local tool complete'; exit 0; fi",
    "  sleep .1",
    "done",
    "exit 1",
  ].join("\n"));
  fixture.callTool("bash", { command: "bash once.sh" });
  fixture.reply("Recovered turn");
  await post("Run one local tool");
  await until(() => existsSync(execution), "Tool did not start");
  const starts = () => page.evaluate(() => window.received.filter(([name]) => name === "tool_execution_start").length);
  await until(async () => (await starts()) === 1, "Initial tool event not delivered");
  await screenshot("tool-running");
  drop(agentEvents);
  await page.context().setOffline(true);
  try {
    await page.waitForFunction(() => !navigator.onLine);
    await delay(600);
    assert.equal(await entry("Run one local tool").count(), 1);
    await screenshot("offline");
  } finally {
    await page.context().setOffline(false);
  }
  await until(async () => (await starts()) >= 2, "Running tool was not replayed");
  assert.equal(await stop.isVisible(), true);
  await screenshot("resumed");
  writeFileSync(join(project, "release"), "");
  await entry("Recovered turn").waitFor();
  await stop.waitFor({ state: "hidden" });
  assert.equal(readFileSync(execution, "utf8"), "started\n");
  assert.equal(await entry("Run one local tool").count(), 1);
  assert.equal(await entry("Recovered turn").count(), 1);
  assert.equal(journal().filter(message => message.role === "toolResult").length, 1);
  assert.equal(journal().filter(message => message.role === "user" && JSON.stringify(message.content).includes("Run one local tool")).length, 1);
  await screenshot("recovered");
  report.checks.push("offline during tool", "replayed running tool", "one prompt, execution and result");

  const original = "Keep this draft intact";
  await editor.fill(original);
  const release = fixture.reply("Partial rewrite", true);
  try {
    await page.getByRole("button", { name: /^Quick rewrite/ }).click();
    await page.getByText("Partial rewrite", { exact: true }).waitFor();
    drop("/api/prompt-optimization");
    await page.getByText("Partial rewrite", { exact: true }).waitFor({ state: "hidden" });
    assert.equal(await editor.inputValue(), original);
    await screenshot("truncated");
    report.checks.push("truncated NDJSON preserved draft");
  } finally {
    release();
  }
  assert.equal(fixture.queue.length, 0);
  assert.equal(report.calls.length, 5);
  assert.deepEqual(report.unprefixed, []);
  assert.deepEqual(report.errors, []);
}

let browser;
try {
  seedWorkspace(home);
  prepareConversation(home);
  await connectModel(fixture.provider, home);
  browser = await chromium.launch({ channel: "chrome" });
  report.chrome = browser.version();
  await withProductionCli(resolve(target), home, origin => withProxy(origin, async (url, drop) => {
    const page = await browser.newPage({ viewport, locale: "en-US", reducedMotion: "reduce" });
    try {
      await exercise(page, url, drop);
    } catch (error) {
      await page.screenshot({ path: join(out, "failure.png") });
      throw error;
    } finally {
      report.events = await page.evaluate(() => window.received);
      await page.close();
    }
  }), log);
  report.passed = true;
  console.log(report.checks);
} finally {
  await browser?.close();
  fixture.provider.close();
  fixture.provider.closeAllConnections();
  writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2) + "\n");
  log.end();
  rmSync(home, { recursive: true, force: true });
}

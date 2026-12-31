// node e2e/platform-services.mjs <installed baseline> <installed candidate> [--smoke]
import { isHomeEnabled, landingSettings } from "./landing-view.mjs";
import assert from "node:assert/strict";
import { copyFileSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { cpus, loadavg, platform, release, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { withProductionCli } from "../tests/production-cli.mjs";

const [baseline, candidate] = process.argv.slice(2, 4).map(dir => realpathSync(dir));
assert.ok(baseline && candidate && baseline !== candidate, "Expected two different production package directories");
const smoke = process.argv[4] === "--smoke";
const rounds = smoke ? 2 : 30;
const root = resolve(import.meta.dirname, "..");
const directory = join(root, "test-results/p1-5/demo");
mkdirSync(directory, { recursive: true });
const artifacts = mkdtempSync(join(directory, "run-"));
console.error("Platform services evidence", artifacts);
const report = {
  node: process.version, os: platform() + " " + release(), arch: process.arch, cpus: cpus().length, load: loadavg(),
  builds: [baseline, candidate].map(dir => readFileSync(join(dir, ".next/BUILD_ID"), "utf8").trim()),
  smoke, rounds, warmups: 1, failures: [],
};
const temp = realpathSync(mkdtempSync(join(tmpdir(), "pi-platform-")));
const log = createWriteStream(join(artifacts, "server.log"));
const row = 'button[aria-label^="platform-counter:"]';
const button = (node, name) => node.getByRole("button", { name, exact: true });
const capture = ({ page, side }, name) => page.screenshot({ path: join(artifacts, side + "-" + name + ".png") });
const entries = path => existsSync(path) ? readFileSync(path, "utf8").trim().split("\n").map(line => JSON.parse(line)) : [];

function seed(side) {
  const home = join(temp, side);
  const cwd = join(home, "project");
  const agent = join(home, "agent");
  const extension = join(agent, "extensions/probe");
  mkdirSync(join(extension, "web"), { recursive: true });
  mkdirSync(join(agent, "sessions/demo"), { recursive: true });
  mkdirSync(cwd);
  const timestamp = "2026-08-23T00:00:00.000Z";
  const session = [
    { type: "session", id: "platform", version: 3, timestamp, cwd },
    { type: "message", id: "u", parentId: null, timestamp, message: { role: "user", content: "Platform" } },
    { type: "message", id: "a", parentId: "u", timestamp, message: { role: "assistant", provider: "e2e", model: "local", content: "Ready" } },
  ];
  writeFileSync(join(agent, "sessions/demo/2026-08-23T00-00-00-000Z_platform.jsonl"), session.map(e => JSON.stringify(e)).join("\n") + "\n");
  writeFileSync(join(agent, "models.json"), JSON.stringify({
    providers: {
      e2e: { baseUrl: "http://127.0.0.1:9/v1", api: "openai-completions", apiKey: "fixture", models: [{ id: "local", name: "Local fixture" }] },
    },
  }));
  const fixtures = join(import.meta.dirname, "platform-services");
  copyFileSync(join(fixtures, "probe.js"), join(extension, "index.js"));
  copyFileSync(join(fixtures, "reply.js"), join(extension, "web/reply.js"));
  const counter = join(home, "starts.jsonl");
  const script = join(home, "counter.mjs");
  const fixture = pathToFileURL(join(root, "lib/__fixtures__/mcp-env-server.mjs")).href;
  writeFileSync(script, `import { appendFileSync } from "node:fs";
appendFileSync(${JSON.stringify(counter)}, process.pid + "\\n");
await import(${JSON.stringify(fixture)});
`);
  writeFileSync(join(agent, "mcp.json"), JSON.stringify({
    mcpServers: { "platform-counter": { command: process.execPath, args: [script] } },
  }));
  return { side, home, counter, responses: join(home, "responses.jsonl") };
}

async function until(check, message) {
  for (const end = Date.now() + 10000; !check(); await delay(25)) assert.ok(Date.now() < end, message);
}

// Take the end timestamp in Chrome, before any Playwright polling/IPC delay.
// The CLI and Chrome run on the same host, so Date.now() uses the same epoch.
async function arm(page, selector) {
  await page.evaluate(target => {
    window.hit = null;
    function check() {
      const element = document.querySelector(target);
      if (element && !element.disabled && element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) {
        const { x, y, width, height } = element.getBoundingClientRect();
        if (element.contains(document.elementFromPoint(x + width / 2, y + height / 2))) {
          window.hit = Date.now();
          return;
        }
      }
      requestAnimationFrame(check);
    }
    requestAnimationFrame(check);
  }, selector);
}

async function ready(page) {
  return (await page.waitForFunction(() => window.hit)).jsonValue();
}

async function openList({ page, withHome }) {
  const nav = page.getByRole("navigation", { name: "Settings", exact: true });
  // Merely switching sections retains the previous list. Remount Settings
  // on General so every measured click fetches a fresh MCP overview.
  if (await nav.isVisible()) {
    await button(nav, "General").click();
    await page.keyboard.press("Escape");
    await nav.waitFor({ state: "detached" });
  }
  await landingSettings(page, withHome).click();
  await page.locator(row).waitFor({ state: "detached" });
  const mcp = button(nav, "MCP");
  await arm(page, row);
  await mcp.evaluate(el => el.addEventListener("click", () => { window.clicked = Date.now(); }, { capture: true, once: true }));
  const [response] = await Promise.all([
    page.waitForResponse(res => new URL(res.url()).pathname === "/api/mcp" && res.request().method() === "GET"),
    mcp.click(),
  ]);
  assert.equal(response.status(), 200);
  assert.deepEqual((await response.json()).servers.map(s => [s.scope, s.name]), [["global", "platform-counter"]]);
  return await ready(page) - await page.evaluate(() => window.clicked);
}

async function testMcp(server) {
  const { page, counter } = server;
  await page.locator(row).click();
  const test = button(page, "Test connection");
  await test.waitFor();
  await capture(server, "before-test");
  assert.deepEqual(entries(counter), [], "Listing servers started MCP");
  const [response] = await Promise.all([
    page.waitForResponse(res => new URL(res.url()).pathname === "/api/mcp/test"),
    test.click(),
  ]);
  assert.equal(response.status(), 200);
  const { name, result } = await response.json();
  assert.equal(name, "platform-counter");
  assert.equal(result.state, "connected", result.error);
  assert.deepEqual(result.tools.map(tool => tool.name), ["env_has", "env_get", "spawn_child", "record"]);
  await button(page, "platform-counter: Connected when tested").waitFor();
  await capture(server, "connected");
  const [pid] = entries(counter);
  assert.ok(Number.isInteger(pid) && pid > 0);
  await until(() => {
    try { process.kill(pid, 0); return false; }
    catch (error) { if (error.code !== "ESRCH") throw error; return true; }
  }, "MCP still alive after Test");
  assert.deepEqual(entries(counter), [pid]);
  return { listStarts: 0, testStarts: 1, exitedPid: pid, tools: result.tools.map(t => t.name) };
}

async function reply(server, id) {
  const { page, responses } = server;
  const label = "Reply " + id;
  const card = id === "card";
  await page.locator(".chat-input-textarea:visible").fill("/probe " + id);
  if (!card) await arm(page, '[data-extension-option][aria-label="' + label + '"]');
  await button(page, "Send").click();
  const end = card ? null : await ready(page);
  const choice = card
    ? button(page.frameLocator("iframe[data-web-card]"), label)
    : page.getByRole("dialog", { name: "Platform probe" }).getByText(label, { exact: true });
  await choice.waitFor();
  if (card || id === "0") await capture(server, id);
  await choice.click();
  await choice.waitFor({ state: "hidden" });
  await until(() => entries(responses).at(-1)?.id === id, "The extension did not receive " + label);
  const record = entries(responses).at(-1);
  assert.equal(record.answer, label);
  if (!card) return end - record.requestedAt;
}

function stats(samplesMs) {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  return { count: sorted.length, median: (sorted[mid - 1] + sorted[mid]) / 2, p95: sorted[Math.ceil(0.95 * sorted.length) - 1], samplesMs };
}

async function compare(servers, action) {
  const samples = [[], []];
  for (let i = 0; i <= rounds; i++) {
    for (const [index, server] of servers.entries()) {
      await server.page.bringToFront();
      const ms = await action(server, String(i));
      assert.ok(Number.isFinite(ms) && ms >= 0);
      if (i) samples[index].push(ms);
    }
  }
  const [base, candidate] = samples.map(stats);
  const limitMs = Math.max(20, base.p95 * 0.1);
  const deltaMs = candidate.p95 - base.p95;
  return { base, candidate, deltaMs, limitMs, T: smoke ? null : deltaMs <= limitMs };
}

async function measure(servers) {
  const browser = await chromium.launch({ channel: "chrome" });
  report.chrome = browser.version();
  try {
    for (const server of servers) {
      const page = server.page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "en-US", reducedMotion: "reduce" });
      page.setDefaultTimeout(10000);
      server.withHome = await isHomeEnabled(server.url);
      await page.goto(server.url);
    }
    report.mcpList = await compare(servers, openList);
    for (const server of servers) {
      const { page, side, url } = server;
      await page.bringToFront();
      report[side] = await testMcp(server);
      await page.goto(url + "/?session=platform");
      await reply(server, "card");
    }
    report.extensionSelect = await compare(servers, reply);
    for (const { side, responses } of servers) {
      const answers = entries(responses);
      assert.equal(answers.length, rounds + 2);
      report[side].answers = answers;
    }
  } catch (error) {
    for (const server of servers) if (server.page) await capture(server, "failure").catch(() => {});
    throw error;
  } finally {
    await browser.close();
  }
}

try {
  const base = seed("base");
  const next = seed("candidate");
  await withProductionCli(baseline, base.home, url =>
    withProductionCli(candidate, next.home, other => measure([{ ...base, url }, { ...next, url: other }]), log), log);
  if (!smoke && (!report.mcpList.T || !report.extensionSelect.T)) process.exitCode = 1;
} catch (error) {
  report.failures.push(String(error));
  throw error;
} finally {
  report.loadAfter = loadavg();
  const json = JSON.stringify(report, null, 2);
  writeFileSync(join(artifacts, "summary.json"), json + "\n");
  console.log(json);
  log.end();
  rmSync(temp, { recursive: true, force: true });
}

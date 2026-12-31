// Exercise the installed CLI, real pi extension runner and a local Bash command.
// No provider is contacted. This script creates and owns every session it uses.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { withWorkspaceRoutes } from "../tests/contracts/standalone-workspace.mjs";
import { chromium } from "playwright";

const root = resolve(import.meta.dirname, "..");
const target = resolve(process.env.E2E_SERVER_DIR || root);
assert.ok(existsSync(join(target, ".next/BUILD_ID")), "Set E2E_SERVER_DIR to an installed package or production build");
const directory = join(root, process.env.E2E_SERVICE_DIR ? "test-results/p4-4/lifecycle" : "test-results/p1-2/demo");
mkdirSync(directory, { recursive: true });
const artifacts = mkdtempSync(join(directory, "run-"));
console.log("Session lifecycle screenshots and server log", artifacts);
const home = mkdtempSync(join(tmpdir(), "pi-web-lifecycle-"));
const agent = join(home, "agent");
const project = join(home, "project");
const sessionFile = (id) => join(agent, "sessions", "demo", `2026-08-23T00-00-00-000Z_${id}.jsonl`);
const journal = join(home, "extension.log");
const lines = (file) => readFileSync(file, "utf8").trim().split("\n");
const output = () => lines(sessionFile("accept")).map(line => JSON.parse(line).message)
  .filter(message => message?.role === "bashExecution");

function seed() {
  mkdirSync(project);
  mkdirSync(join(agent, "extensions"), { recursive: true });
  mkdirSync(join(agent, "sessions", "demo"), { recursive: true });
  const timestamp = "2026-08-23T00:00:00.000Z";
  for (const id of ["accept", "cancel"]) {
    const entries = [
      { type: "session", id, version: 3, timestamp, cwd: project },
      { type: "message", id: "u", parentId: null, timestamp, message: { role: "user", content: `Test session · ${id}` } },
      { type: "message", id: "a", parentId: "u", timestamp, message: { role: "assistant", provider: "e2e", model: "local", content: "Ready" } },
    ];
    writeFileSync(sessionFile(id), entries.map(entry => JSON.stringify(entry)).join("\n") + "\n");
  }
  writeFileSync(join(agent, "models.json"), JSON.stringify({
    providers: {
      e2e: { baseUrl: "http://127.0.0.1:9/v1", api: "openai-completions", apiKey: "fixture", models: [{ id: "local", name: "Local fixture" }] },
    },
  }));
  writeFileSync(join(agent, "extensions", "startup.js"), `
import { appendFileSync } from "node:fs";
export default function (pi) {
  pi.on("session_start", async (_event, ctx) => {
    const record = value => appendFileSync(${JSON.stringify(journal)}, ctx.sessionManager.getSessionId() + " " + value + "\\n");
    record("started");
    const selection = await ctx.ui.select("Workspace startup", ["Continue", "Inspect"]);
    record(selection ?? "cancelled");
    ctx.ui.notify("Startup result · " + (selection ?? "cancelled"));
  });
}`);
  writeFileSync(join(project, "once.sh"), `echo started >> executions
echo "Waiting for reconnection"
for i in {1..300}; do
  if test -f release; then echo "Output after reconnection"; exit 0; fi
  sleep 0.1
done
exit 1
`);
}

async function until(check, description, timeout = 15000) {
  const end = Date.now() + timeout;
  while (!await check()) {
    assert.ok(Date.now() < end, description);
    await delay(100);
  }
}

// Playwright forces focus on its pages, so open this tab in a native Chrome
// context. Reading visibilityState here proves that the real grace timer ran.
async function hiddenLease(browser, url) {
  const cdp = await browser.newBrowserCDPSession();
  const { browserContextId } = await cdp.send("Target.createBrowserContext", { disposeOnDetach: true });
  const { targetId } = await cdp.send("Target.createTarget", { browserContextId, url, newWindow: true });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: false });
  let id = 0;
  const evaluate = async (expression) => {
    const message = JSON.stringify({ id: ++id, method: "Runtime.evaluate", params: { expression, userGesture: true, returnByValue: true } });
    const response = once(cdp, "Target.receivedMessageFromTarget", { signal: AbortSignal.timeout(5000) });
    await cdp.send("Target.sendMessageToTarget", { sessionId, message });
    const [event] = await response;
    const reply = JSON.parse(event.message);
    assert.equal(reply.id, id);
    assert.ok(!reply.error && !reply.result.exceptionDetails, expression);
    return reply.result.result.value;
  };
  const renewals = () => evaluate(`performance.getEntriesByType("resource").filter(e =>
    new URL(e.name).pathname === "/api/agent/accept/lease" && e.responseStatus === 200).map(e => e.startTime)`);
  try {
    await until(async () => (await renewals()).length > 0, "No initial lease");
    const hiddenAt = await evaluate('window.open("about:blank", "_blank"); performance.now()');
    await until(async () => await evaluate("document.hidden"), "Chrome did not hide the session tab");
    await until(async () => (await renewals()).some(t => t > hiddenAt + 45000), "No renewal past the idle deadline", 75000);
    assert.equal(await evaluate("document.visibilityState"), "hidden");
    const times = await renewals();
    assert.ok(times.some(t => t > hiddenAt && t < hiddenAt + 45000));
    await cdp.send("Target.activateTarget", { targetId });
    await until(async () => (await renewals()).length > times.length, "No renewal on return");
    console.log("PASS: hidden Chrome tab renewed its lease beyond the 45s idle timeout", times.map(Math.round));
  } finally {
    await cdp.send("Target.disposeBrowserContext", { browserContextId });
    await cdp.detach();
  }
}

const env = {
  PATH: process.env.PATH, HOME: home, USERPROFILE: home, PI_CODING_AGENT_DIR: agent,
  PI_WEB_DESKTOP_IDLE_TIMEOUT_MS: "45000", PI_WEB_DESKTOP_SKIP_VERSION_CHECK: "1", NEXT_TELEMETRY_DISABLED: "1",
};

let server, serverExited, browser, page;
const log = createWriteStream(join(artifacts, "server.log"));
try {
  seed();
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(target, "bin/pi-web.js"), "--no-open", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: target,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  serverExited = once(server, "close");
  server.stdout.pipe(log, { end: false });
  server.stderr.pipe(log, { end: false });
  await until(async () => {
    assert.equal(server.exitCode, null, "Server exited before readiness");
    const response = await fetch(base + "/api/sessions", { redirect: "error", signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (!response?.ok) return false;
    const { sessions } = await response.json();
    assert.deepEqual(sessions.map(s => [s.id, s.cwd]).sort(), [["accept", project], ["cancel", project]]);
    return true;
  }, "Server readiness timed out", 60000);

  await withWorkspaceRoutes(base, env, exercise, log);
} catch (error) {
  if (page && !page.isClosed()) await page.screenshot({ path: join(artifacts, "failure.png") }).catch(() => {});
  throw error;
} finally {
  await browser?.close();
  if (server && server.exitCode === null && !server.signalCode) {
    server.kill();
    const timer = setTimeout(() => server.kill("SIGKILL"), 10000);
    await serverExited;
    clearTimeout(timer);
  }
  log.end();
  rmSync(home, { recursive: true, force: true });
}

async function exercise(base) {
  const api = async (id, lease = false) => {
    const response = await fetch(base + "/api/agent/" + id + (lease ? "/lease" : "?systemPrompt=0"), {
      method: lease ? "POST" : "GET", signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  browser = await chromium.launch({ channel: "chrome" });
  page = await browser.newPage({ viewport: { width: 1280, height: 820 }, locale: "en-US" });
  page.setDefaultTimeout(15000);
  const screenshot = name => page.screenshot({ path: join(artifacts, name + ".png") });
  const sessionUrl = id => base + "/?session=" + id;
  for (const [id, expected] of [["cancel", "cancelled"], ["accept", "Continue"]]) {
    assert.equal((await api(id, true)).running, false);
    assert.equal((await api(id)).running, false);
    await page.goto(sessionUrl(id), { waitUntil: "domcontentloaded" });
    const dialog = page.getByRole("dialog", { name: "Workspace startup" });
    await dialog.waitFor();
    // Startup is awaiting a dialog before there is a running prompt.
    assert.equal((await api(id, true)).running, false);
    assert.equal((await api(id)).running, true);
    await screenshot(id + "-select");
    if (id === "cancel") await page.keyboard.press("Escape");
    else await dialog.getByText(expected, { exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByText("Startup result · " + expected, { exact: true }).waitFor();
    assert.equal((await api(id, true)).awaitingInput, false);
    await screenshot(id + "-result");
    console.log("PASS: session_start selected", expected);
  }

  const send = async command => {
    await page.locator(".chat-input-textarea:visible").fill("!" + command);
    await page.getByRole("button", { name: "Send", exact: true }).click();
  };
  const stop = page.getByRole("button", { name: "Stop", exact: true });
  await send("bash once.sh");
  await until(() => existsSync(join(project, "executions")), "Shell command did not start");
  assert.equal((await api("accept", true)).running, true);
  await screenshot("before-reload");
  const connected = page.waitForResponse(r => new URL(r.url()).pathname === "/api/agent/accept/events" && r.status() === 200);
  await page.reload({ waitUntil: "domcontentloaded" });
  await connected;
  assert.equal((await api("accept", true)).running, true);
  writeFileSync(join(project, "release"), "");
  await until(() => output().length === 1, "No result after reconnecting");
  assert.equal(output()[0].output, "Waiting for reconnection\nOutput after reconnection\n");
  assert.deepEqual(lines(join(project, "executions")), ["started"]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByText("bash once.sh", { exact: true }).click();
  await page.getByText(/Output after reconnection/).waitFor();
  await screenshot("reconnected");
  console.log("PASS: reconnected during a shell command, one execution and one persisted result");

  await send("sleep 60");
  await until(async () => (await api("accept", true)).running, "Second shell command did not start");
  await stop.click();
  await until(() => output().length === 2, "Stop did not settle the command");
  assert.equal(output()[1].cancelled, true);
  assert.equal((await api("accept", true)).running, false);
  await stop.waitFor({ state: "hidden" });
  await screenshot("stopped");
  console.log("PASS: Stop cancelled the pending command");
  await page.close();
  await hiddenLease(browser, sessionUrl("accept"));
  assert.equal((await api("accept")).running, true);
  assert.deepEqual(lines(journal), ["cancel started", "cancel cancelled", "accept started", "accept Continue"]);
  console.log("PASS: exactly one start and one answer per session");
}

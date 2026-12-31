// node e2e/core-workspace.mjs <installed package> <report directory> [--components=home,git-graph,...]
// --legacy-p2 is only for the P2.2 comparison, where all five views are built in.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { createWriteStream, mkdirSync, mkdtempSync, existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import { productionBuild, testEnvironment, withProductionCli } from "../tests/production-cli.mjs";
import { chromium } from "playwright";
import { monitorWorkspace, openFixtureChat, seedWorkspace, session, viewport } from "./web-workspace.mjs";
import { showSidebarFiles, showSidebarSessions } from "./sidebar.mjs";

const { positionals: [installed, dir], values } = parseArgs({
  allowPositionals: true, options: { components: { type: "string" }, "legacy-p2": { type: "boolean" } },
});
assert.ok(installed && dir, "Expected an installed package and a report directory");
const legacy = values["legacy-p2"] === true;
const ids = ["remote-machines", "prompt-optimization", "session-title-model", "git-graph", "home", "turn-preview"];
const expected = values.components ? values.components.split(",").sort() : [];
assert.ok(expected.every(id => ids.includes(id)) && new Set(expected).size === expected.length);
assert.ok(!legacy || !expected.length);
const has = id => legacy || expected.includes(id);
const target = realpathSync(installed);
const assets = existsSync(join(target, "apps/web/dist/index.html")) ? "apps/web/dist" : "public";
const report = {
  build: productionBuild(target), legacy, expected, checks: [], errors: [],
  probes: 0, remoteProbes: 0, graphRequests: 0, modelCalls: 0, streamClosed: false,
};
mkdirSync(dir, { recursive: true });
const log = createWriteStream(join(dir, "server.log"));
const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-core-workspace-")));
const project = join(home, "project");
const model = { provider: "e2e", id: "local" };
const capture = (page, name) => page.screenshot({ path: join(dir, name + ".png") });
const button = (node, name) => node.getByRole("button", { name, exact: true });
const answer = "Core fixture answered";
const pending = "Core fixture still working";
const manual = "Manual workspace title";

async function until(check, message) {
  for (const end = Date.now() + 10000; !check(); await delay(25)) assert.ok(Date.now() < end, message);
}

// The second reply never finishes on its own. Stop must cancel the actual upstream connection.
const fixture = createServer(async (req, res) => {
  if (req.url.startsWith("/icons/catppuccin/latte/_file.svg?heartbeat=")) {
    report.remoteProbes++;
    return res.writeHead(200, { "Content-Type": "image/svg+xml" }).end(
      readFileSync(join(target, assets, "icons/catppuccin/latte/_file.svg")),
    );
  }
  if (req.method !== "POST" || req.url !== "/v1/chat/completions") return res.writeHead(404).end();
  const number = ++report.modelCalls;
  let body = "";
  for await (const part of req) body += part;
  const data = JSON.parse(body);
  if (data.model !== model.id || number > 2) return res.writeHead(400).end();
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  const event = (delta, finish_reason = null) => res.write("data: " + JSON.stringify({
    id: "fixture-" + number, model: model.id, object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason }],
  }) + "\n\n");
  event({ role: "assistant", content: number === 1 ? answer : pending });
  if (number === 2) {
    res.once("close", () => { report.streamClosed = true; });
    return;
  }
  event({}, "stop");
  res.end("data: [DONE]\n\n");
});

function seed(origin) {
  const file = seedWorkspace(home);
  const git = (...args) => execFileSync("git", args, { cwd: project, env: testEnvironment(home) });
  git("init", "-q", "-b", "main");
  git("add", "--", "note.txt");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Workspace fixture");
  const path = join(home, "agent/models.json");
  const config = JSON.parse(readFileSync(path, "utf8"));
  config.providers.e2e.baseUrl = origin + "/v1";
  writeFileSync(path, JSON.stringify(config));
  writeFileSync(join(home, "agent/settings.json"), JSON.stringify({ defaultProvider: model.provider, defaultModel: model.id }));
  return file;
}

async function checkMissingEndpoints(page) {
  report.unavailable = {};
  for (const [id, url, body] of [
    ["prompt-optimization", "/api/prompt-optimization", { model, mode: "quick", draft: "Fixture", cwd: project, sessionId: session }],
    ["session-title-model", "/api/sessions/" + session + "/auto-name", { model }],
  ]) {
    if (has(id)) continue;
    const status = await page.evaluate(async ({ url, body }) => (await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    })).status, { url, body });
    report.unavailable[id] = status;
    assert.ok([403, 404, 410].includes(status), url + " returned " + status);
    assert.equal(report.modelCalls, 0);
  }
}

async function checkSettings(page) {
  await button(page, "Settings").click();
  const nav = page.getByRole("navigation", { name: "Settings", exact: true });
  await button(nav, "General").click();
  for (const id of ids) {
    const toggle = page.getByRole("switch", { name: id, exact: true });
    if (expected.includes(id)) {
      await toggle.waitFor();
      assert.ok(await toggle.isChecked() && await toggle.isEnabled(), "Inactive component " + id);
    } else {
      assert.equal(await toggle.count(), 0, "Unexpected component " + id);
    }
  }
  assert.equal(await button(nav, "Remote machines").count(), Number(has("remote-machines")));
  const tab = button(nav, "Personalization");
  if (has("prompt-optimization") || has("session-title-model")) {
    await tab.click();
    for (const [id, label] of [["prompt-optimization", "Quick rewrite"], ["session-title-model", "Session title model"]]) {
      const control = button(page, label);
      if (has(id)) await control.waitFor();
      else assert.equal(await control.count(), 0, label);
    }
  } else {
    assert.equal(await tab.count(), 0);
  }
  await capture(page, "settings");
  await page.keyboard.press("Escape");
  await nav.waitFor({ state: "detached" });
  report.checks.push("component switches and settings");
}

async function checkFile(page, file) {
  await showSidebarFiles(page);
  const rail = page.locator("[data-desktop-files]");
  await button(rail, legacy ? "Git" : "Changes").click();
  if (!legacy) await rail.getByRole("region", { name: "Changes", exact: true }).waitFor();
  const graph = rail.getByRole("region", { name: legacy ? "Git Graph" : "Graph", exact: true });
  if (has("git-graph")) {
    if (!legacy) await button(rail, "Graph").click();
    await graph.getByText("Workspace fixture", { exact: true }).waitFor();
    await capture(page, "graph");
  } else {
    assert.equal(await button(rail, "Graph").count(), 0);
    assert.equal(await graph.count(), 0);
  }
  await showSidebarFiles(page);
  await page.locator("#session-sidebar-panel-files").getByTitle(file.replaceAll("\\", "/"), { exact: true }).click();
  const viewer = page.locator("[data-workspace-viewer]:visible");
  await button(viewer, "Edit").click();
  const updated = "Core workspace saved this note.";
  await viewer.locator("textarea.file-text-editor").fill(updated);
  const [response] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).searchParams.get("type") === "write"),
    button(viewer, "Save").click(),
  ]);
  assert.ok(response.ok());
  assert.equal(readFileSync(file, "utf8"), updated);
  await capture(page, "saved");
  await button(page.locator("[data-workspace-bar]"), "Session").click();
  report.checks.push("Git tab and file saved on disk");
}

async function rename(page) {
  await showSidebarSessions(page);
  const selected = page.locator('.session-tree-main[aria-current="true"] .session-tree-title');
  await selected.click({ button: "right" });
  await page.getByRole("menuitem", { name: /^Rename/ }).click();
  const editor = page.getByRole("textbox", { name: "Rename", exact: true });
  await editor.fill(manual);
  const [renamed] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith("/api/sessions/" + session) && res.request().method() === "PATCH"),
    editor.press("Enter"),
  ]);
  assert.ok(renamed.ok());
  await selected.filter({ hasText: manual }).waitFor();
  await capture(page, "renamed");
  report.checks.push("manual rename");
}

async function newSession(page) {
  const group = page.locator('[data-row-key^="group:"]').first();
  await group.hover();
  await group.getByRole("button", { name: /^New session in / }).click();
  await page.waitForURL(url => url.searchParams.get("cwd") === project);
  await page.locator(".new-session-hero").waitFor();
  const input = page.locator(".chat-input-textarea:visible");
  const send = async text => {
    await input.fill(text);
    await button(page, "Send").click();
  };
  await send("Start local fixture");
  const transcript = page.locator(".transcript-rows");
  await transcript.getByText(answer, { exact: true }).first().waitFor();
  await page.waitForURL(url => !!url.searchParams.get("session") && url.searchParams.get("session") !== session);
  report.newSession = new URL(page.url()).searchParams.get("session");
  await capture(page, "sent");
  const stop = button(page, "Stop");
  await stop.waitFor({ state: "hidden" });
  await send("Keep this stream open");
  await page.getByText(pending, { exact: true }).first().waitFor();
  await capture(page, "streaming");
  assert.equal(report.streamClosed, false);
  await stop.click();
  await stop.waitFor({ state: "hidden" });
  await until(() => report.streamClosed, "Stop did not cancel the controlled model stream");
  assert.equal(report.modelCalls, 2);
  await capture(page, "stopped");
  report.checks.push("new session, send, Stop and upstream cancellation");
}

async function verify(page, base, origin, file) {
  const response = await page.request.get(base + "/api/components");
  assert.equal(response.status(), 200);
  const { components } = await response.json();
  report.components = components;
  assert.deepEqual(components.map(c => c.id).sort(), expected);
  assert.ok(components.every(c => c.enabled && c.protocol === 1));
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.searchParams.has("heartbeat")) report.probes++;
    if (url.pathname === "/api/git/log") report.graphRequests++;
  });
  await page.addInitScript(origin => {
    localStorage.setItem("pi-web-desktop:machines:v1", JSON.stringify([
      { name: "Local fixture", address: origin, icon: "server", mode: "tab" },
    ]));
    sessionStorage.setItem("pi-web-desktop:home", "/");
  }, origin);
  await page.goto(base);
  if (has("home")) await page.locator("#home-heading").waitFor();
  else await page.locator(".chat-input-textarea:visible").waitFor();
  assert.equal(await page.locator("#home-heading:visible").count(), Number(has("home")));
  await capture(page, "startup");

  const input = await openFixtureChat(page, base);
  assert.equal(await page.locator("#home-heading:visible").count(), 0);
  for (const [id, control] of [
    ["prompt-optimization", button(page, "Prompt optimization")],
    ["session-title-model", button(page, "Generate title")],
    ["remote-machines", page.getByRole("navigation", { name: "Machines" })],
  ]) {
    if (has(id)) await control.waitFor();
    else assert.equal(await control.count(), 0, id);
  }
  report.checks.push("manifest, startup and existing session deep link");
  await capture(page, "existing");
  await checkSettings(page);
  await checkMissingEndpoints(page);
  await checkFile(page, file);
  assert.equal(await input.inputValue(), "pi");
  await rename(page);
  await newSession(page);
  await page.goto(base + "/?session=" + session);
  await page.locator('.session-tree-main[aria-current="true"] .session-tree-title').filter({ hasText: manual }).waitFor();
  await page.getByText("Local session ready", { exact: true }).first().waitFor();
  assert.equal(await page.locator("#home-heading:visible").count(), 0);
  assert.equal(report.modelCalls, 2);
  assert.equal(report.probes > 0, has("remote-machines"));
  assert.equal(report.remoteProbes > 0, has("remote-machines"));
  assert.equal(report.graphRequests > 0, has("git-graph"));
  assert.deepEqual(report.errors, []);
  report.checks.push("deep link round trip, heartbeat and Git log request counts");
}

try {
  fixture.listen(0, "127.0.0.1");
  await once(fixture, "listening");
  const origin = "http://127.0.0.1:" + fixture.address().port;
  const file = seed(origin);
  await withProductionCli(target, home, async base => {
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      report.chrome = browser.version();
      const page = await browser.newPage({ viewport, locale: "en-US", reducedMotion: "reduce" });
      monitorWorkspace(page, report.errors);
      try {
        await verify(page, base, origin, file);
      } catch (error) {
        await capture(page, "failure").catch(() => {});
        throw error;
      }
    } finally {
      await browser.close();
    }
  }, log);
  console.log("PASS", expected, report.checks, report.modelCalls, "model calls", report.probes, "heartbeats");
} catch (error) {
  report.failure = String(error);
  throw error;
} finally {
  log.end();
  fixture.close();
  fixture.closeAllConnections();
  writeFileSync(join(dir, "summary.json"), JSON.stringify(report, null, 2) + "\n");
  rmSync(home, { recursive: true, force: true });
}

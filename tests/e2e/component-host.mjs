// node tests/e2e/component-host.mjs <installed production package built with tests/fixtures/components/*>
import { repositoryRoot } from "../helpers/paths.mjs";
import assert from "node:assert/strict";
import {
  copyFileSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { productionBuild, withProductionCli } from "../production-cli.mjs";

const target = realpathSync(process.argv[2]);
const directory = join(repositoryRoot, "test-results/p2-2/demo");
mkdirSync(directory, { recursive: true });
const artifacts = mkdtempSync(join(directory, "run-"));
console.error("Component host evidence", artifacts);
const report = {
  build: productionBuild(target),
  node: process.version, events: [], errors: [], checks: [],
};
const log = createWriteStream(join(artifacts, "server.log"));
const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-components-")));
const agent = join(home, "agent");
const cwd = join(home, "project");
const ids = ["probe-ok", "probe-fail", "probe-render", "probe-wait"];
const button = (page, name) => page.getByRole("button", { name, exact: true });
const toggle = (page, name) => page.getByRole("switch", { name, exact: true });
const editor = page => page.locator(".chat-input-textarea:visible");
const panels = page => page.getByRole("button", { name: /^Component probe · / });
const nav = page => page.getByRole("navigation", { name: "Settings", exact: true });
const capture = (page, name) => page.screenshot({ path: join(artifacts, name + ".png") });

function seed() {
  mkdirSync(join(agent, "sessions/demo"), { recursive: true });
  mkdirSync(cwd);
  const timestamp = "2026-08-23T00:00:00.000Z";
  const session = [
    { type: "session", id: "platform", version: 3, timestamp, cwd },
    { type: "message", id: "u", parentId: null, timestamp, message: { role: "user", content: "Local session" } },
    { type: "message", id: "a", parentId: "u", timestamp, message: { role: "assistant", provider: "e2e", model: "local", content: "Ready" } },
  ];
  writeFileSync(join(agent, "sessions/demo/2026-08-23T00-00-00-000Z_platform.jsonl"), session.map(e => JSON.stringify(e)).join("\n") + "\n");
  writeFileSync(join(agent, "models.json"), JSON.stringify({
    providers: {
      e2e: { baseUrl: "http://127.0.0.1:9/v1", api: "openai-completions", apiKey: "fixture", models: [{ id: "local", name: "Local fixture" }] },
    },
  }));
}

function installPiExtension() {
  const extension = join(agent, "extensions/probe");
  mkdirSync(join(extension, "web"), { recursive: true });
  const fixtures = join(import.meta.dirname, "platform-services");
  copyFileSync(join(fixtures, "probe.js"), join(extension, "index.js"));
  copyFileSync(join(fixtures, "reply.js"), join(extension, "web/reply.js"));
}

async function until(check, message, timeout = 10000) {
  for (const end = Date.now() + timeout; !check(); await delay(25)) assert.ok(Date.now() < end, message);
}

async function settings(page, section = "General") {
  await button(page, "Settings").click();
  await button(nav(page), section).click();
  if (section === "General") await toggle(page, "probe-wait").scrollIntoViewIfNeeded();
}

async function closeSettings(page) {
  await page.keyboard.press("Escape");
  await nav(page).waitFor({ state: "detached" });
}

async function setEnabled(page, id, enabled) {
  assert.equal(await toggle(page, id).isChecked(), !enabled);
  const [response] = await Promise.all([
    page.waitForResponse(res => new URL(res.url()).pathname === "/api/components" && res.request().method() === "PUT"),
    toggle(page, id).click(),
  ]);
  assert.equal(response.status(), 200);
  await page.getByRole("switch", { name: id, checked: enabled, disabled: false, exact: true }).waitFor();
}

// Count actual live listeners, including listeners left behind by a previous activation.
async function checkPanel(page, count) {
  assert.equal(await panels(page).count(), count);
  assert.equal(await page.evaluate(() => {
    let replies = 0;
    const receive = () => replies++;
    window.addEventListener("p2:pong", receive);
    window.dispatchEvent(new Event("p2:ping"));
    window.removeEventListener("p2:pong", receive);
    return replies;
  }), count);
}

async function checkState(page, enabled) {
  const data = await page.evaluate(async () => (await fetch("/api/components")).json());
  assert.deepEqual(data.components.map(item => item.id).sort(), [...ids].sort());
  assert.deepEqual(data.components.filter(item => item.enabled).map(item => item.id), enabled);
}

async function exerciseHost(page) {
  const event = name => report.events.find(item => item.name === "[p2] " + name);
  await until(() => event("wait:start"), "Blocked fixture did not start");
  const draft = "Local editing works while components are loading.";
  await editor(page).fill(draft);
  const first = await editor(page).elementHandle();
  async function checkDraft() {
    assert.equal(await editor(page).evaluate((element, original) => element === original, first), true);
    assert.equal(await editor(page).evaluate(element => element.value ?? element.textContent), draft);
  }
  await checkDraft();
  report.inputMsAfterStart = Date.now() - event("wait:start").at;
  assert.ok(!event("wait:end"), "Local editing waited for the stalled component");
  await button(page, "Component probe · 0").click();
  await button(page, "Component probe · 1").waitFor();
  await checkPanel(page, 1);
  await capture(page, "01-compose");
  for (const id of ["fail", "render", "wait"]) {
    await until(() => event(id + ":abort"), "Component did not clean up: " + id);
  }
  await settings(page);
  for (const id of ids) assert.equal(await toggle(page, id).isChecked(), true);
  for (const id of ids.slice(1)) {
    await page.locator("#component-error-" + id).filter({ hasText: "Unavailable" }).waitFor();
  }
  await capture(page, "02-isolated-errors");
  for (const id of ids) await setEnabled(page, id, false);
  await capture(page, "03-disabled");
  await closeSettings(page);
  await checkPanel(page, 0);
  await checkDraft();
  await checkState(page, []);
  await capture(page, "04-draft-preserved");

  await settings(page);
  await setEnabled(page, "probe-ok", true);
  await closeSettings(page);
  await button(page, "Component probe · 0").waitFor();
  await checkPanel(page, 1);
  await checkDraft();
  await capture(page, "05-enabled-again");
  await settings(page);
  await setEnabled(page, "probe-ok", false);
  await closeSettings(page);
  await until(() => event("wait:end"), "Missing late result", 35000);
  report.waitMs = event("wait:end").at - event("wait:start").at;
  assert.ok(report.inputMsAfterStart < report.waitMs);
  assert.equal(report.events.filter(e => e.name === "[p2] ok:abort").length, 2);
  await checkPanel(page, 0);
  await checkDraft();
  assert.equal(await button(page, "Late component").count(), 0);
  await checkState(page, []);
  report.checks.push("input-during-wait", "error-isolation", "cleanup", "single-listener", "late-result-ignored");
}

async function exerciseExtension(page) {
  await checkState(page, []);
  await checkPanel(page, 0);
  await editor(page).fill("/probe 1");
  await button(page, "Send").click();
  const choice = page.getByRole("dialog", { name: "Platform probe" }).getByText("Reply 1", { exact: true });
  await choice.waitFor();
  await capture(page, "06-extension-alone");
  await choice.click();
  await choice.waitFor({ state: "hidden" });
  const replies = join(home, "responses.jsonl");
  await until(() => existsSync(replies) && readFileSync(replies, "utf8").includes("\n"), "Pi did not receive an answer");
  report.reply = JSON.parse(readFileSync(replies, "utf8"));
  assert.equal(report.reply.answer, "Reply 1");
  await settings(page);
  for (const id of ids) assert.equal(await toggle(page, id).isChecked(), false);
  assert.ok(!report.events.some(item => item.run === "extension"), "Disabled component activated on restart");
  await setEnabled(page, "probe-ok", true);
  await closeSettings(page);
  await button(page, "Component probe · 0").waitFor();
  await checkPanel(page, 1);
  await settings(page, "Plugins");
  const [response] = await Promise.all([
    page.waitForResponse(res => new URL(res.url()).pathname === "/api/plugins" && res.request().method() === "POST"),
    toggle(page, "Disable extension").click(),
  ]);
  assert.equal(response.status(), 200);
  assert.deepEqual((await response.json()).standaloneExtensions.map(item => item.enabled), [false]);
  await toggle(page, "Enable extension").waitFor();
  await capture(page, "07-pi-disabled");
  await closeSettings(page);
  await checkPanel(page, 1);
  await checkState(page, ["probe-ok"]);
  report.checks.push("pi-reply-with-components-off", "pi-disable-preserved-component");
}

async function verifyRestart(page) {
  await button(page, "Component probe · 0").click();
  await button(page, "Component probe · 1").waitFor();
  await checkPanel(page, 1);
  await checkState(page, ["probe-ok"]);
  await capture(page, "08-restarted");
  await settings(page, "Plugins");
  await toggle(page, "Enable extension").waitFor();
  report.checks.push("independent-states-persisted");
}

async function run(browser, name, test) {
  await withProductionCli(target, home, async url => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US", reducedMotion: "reduce" });
    await context.tracing.start({ screenshots: true, snapshots: true });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("console", item => {
      if (item.text().startsWith("[p2] ")) report.events.push({ run: name, name: item.text(), at: Date.now() });
    });
    page.on("pageerror", error => report.errors.push(error.message));
    try {
      await page.goto(url + "/?session=platform", { waitUntil: "domcontentloaded" });
      await editor(page).waitFor();
      await test(page);
    } catch (error) {
      await capture(page, name + "-failed").catch(() => {});
      throw error;
    } finally {
      await context.tracing.stop({ path: join(artifacts, name + ".zip") });
      await context.close();
    }
  }, log);
}

let browser;
try {
  seed();
  browser = await chromium.launch({ channel: "chrome" });
  report.chrome = browser.version();
  await run(browser, "host", exerciseHost);
  installPiExtension();
  await run(browser, "extension", exerciseExtension);
  await run(browser, "restart", verifyRestart);
  assert.deepEqual(report.errors, []);
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  report.failed = error.stack;
  throw error;
} finally {
  await browser?.close();
  writeFileSync(join(artifacts, "report.json"), JSON.stringify(report, null, 2) + "\n");
  log.end();
  rmSync(home, { recursive: true, force: true });
}

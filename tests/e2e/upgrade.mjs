// node tests/e2e/upgrade.mjs <previous installed package> <candidate installed package> [results] [package without components]
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { platform, release, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { productionBuild, testEnvironment } from "../production-cli.mjs";
import { connectModel, modelFixture, prepareConversation } from "./ai-model-fixture.mjs";
import { checkBrowserMigration } from "./migration.mjs";
import { seedWorkspace, viewport } from "./web-workspace.mjs";

const [, , previous, candidate, output = "test-results/p6-3", withoutComponents] = process.argv;
const old = realpathSync(previous);
const next = realpathSync(candidate);
assert.notEqual(old, next, "Expected two distinct installations");
mkdirSync(output, { recursive: true });
const out = mkdtempSync(join(output, "run-"));
console.log(out);
const log = createWriteStream(join(out, "server.log"));
const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-installation-upgrade-")));
const agent = join(home, "agent");
const project = join(home, "project");
const journal = id => join(agent, "sessions/demo/2026-08-23T00-00-00-000Z_" + id + ".jsonl");
const entries = () => readFileSync(journal("platform"), "utf8").trim().split("\n").map(line => JSON.parse(line));
const report = {
  started: new Date().toISOString(), node: process.version, os: platform() + " " + release(), arch: process.arch,
  command: process.argv, services: [], checkpoints: [], calls: [], errors: [],
};
const model = modelFixture(report);
const title = "Workspace handover";
const unread = "pi-web:unread-session-ids";
const draft = "pi-web-desktop:draft:platform";
const preference = "pi-web-desktop:prompt-optimization:v1:quick";
const choice = JSON.stringify({ provider: "e2e", id: "local" });
const prompt = i => "Continue handover " + i;
const answer = i => "Saved response " + i;
const note = i => "Unsent draft after step " + i;

function seed() {
  seedWorkspace(home);
  prepareConversation(home);
  const timestamp = "2026-08-23T00:00:00.000Z";
  for (const id of ["archived", "unread"]) {
    const rows = [
      { type: "session", id, version: 3, timestamp, cwd: project },
      { type: "message", id: "u", parentId: null, timestamp,
        message: { role: "user", content: id + " companion", timestamp: Date.parse(timestamp) } },
    ];
    writeFileSync(journal(id), rows.map(row => JSON.stringify(row)).join("\n") + "\n");
  }
}

async function reserve(port = 0) {
  const server = createServer(socket => socket.destroy());
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return { port: server.address().port, release: () => new Promise(done => server.close(done)) };
}

async function json(base, path, body, method = "POST") {
  const response = await fetch(base + path, {
    redirect: "error", signal: AbortSignal.timeout(12000),
    ...(body ? { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  assert.equal(response.status, 200, path + " " + response.status);
  return response.json();
}

// Switching versions must not race a still-active CLI or serve another workspace.
async function installed(target, port, run) {
  const base = "http://127.0.0.1:" + port;
  const pkg = JSON.parse(readFileSync(join(target, "package.json"), "utf8"));
  assert.equal(pkg.name, "@littlecabbage/pi-web-desktop");
  const script = join(target, pkg.bin["pi-web-desktop"]);
  const child = spawn(process.execPath, [script, "--no-open", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: target, env: testEnvironment(home), stdio: ["ignore", "pipe", "pipe"],
  });
  const ended = once(child, "close");
  child.stdout.pipe(log, { end: false });
  child.stderr.pipe(log, { end: false });
  const service = { target, build: productionBuild(target), pid: child.pid, base };
  report.services.push(service);
  try {
    const deadline = Date.now() + 45000;
    while (true) {
      assert.ok(Date.now() < deadline, "No startup confirmation for " + base);
      assert.equal(child.exitCode, null, "CLI exited before readiness");
      try {
        assert.deepEqual(await json(base, "/api/home"), { home });
        assert.equal((await json(base, "/api/cwd/browse?path=~")).path, home);
        break;
      } catch (error) {
        if (error.cause?.code !== "ECONNREFUSED") throw error;
        await delay(100);
      }
    }
    await run(base);
  } finally {
    child.kill();
    const force = setTimeout(() => child.kill("SIGKILL"), 15000);
    const [code, signal] = await ended;
    clearTimeout(force);
    service.exit = { code, signal };
    assert.ok(signal === "SIGTERM" || signal === null && (code === 143 || code === 0), "CLI stopped unexpectedly");
    await assert.rejects(fetch(base + "/api/home", { signal: AbortSignal.timeout(3000) }),
      error => error.cause?.code === "ECONNREFUSED");
  }
}

const ui = "/api/sessions/ui-state";
async function initialize(base) {
  await json(base, ui, { action: "set", ids: ["platform"], pinned: true });
  await json(base, ui, { action: "set", ids: ["archived"], archived: true });
  const named = await json(base, "/api/agent/platform", { type: "set_session_name", name: title });
  assert.equal(named.success, true);
}

async function state(base) {
  const { state } = await json(base, ui);
  assert.ok(state.sessions.platform.pinnedAt);
  assert.ok(state.sessions.archived.archivedAt);
  return { pinned: state.sessions.platform.pinnedAt, archived: state.sessions.archived.archivedAt };
}

let previousEntries = [];
function persisted(count) {
  const rows = entries();
  assert.deepEqual(rows.slice(0, previousEntries.length), previousEntries, "Earlier journal rows changed");
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length, "Duplicate journal entry IDs");
  previousEntries = rows;
  // A session start may append system context. Count conversation turns separately.
  const all = rows.filter(row => row.type === "message").map(row => row.message);
  report.messageRoles = all.map(message => message.role);
  const messages = all.filter(message => message.role === "user" || message.role === "assistant");
  assert.equal(messages.length, 2 + count * 2, "Unexpected duplicate or missing journal entries");
  for (let i = 1; i <= count; i++) {
    for (const [index, role, text] of [[2 * i, "user", prompt(i)], [2 * i + 1, "assistant", answer(i)]]) {
      assert.equal(messages[index].role, role);
      const { content } = messages[index];
      assert.equal(typeof content === "string" ? content : content.map(part => part.text).join(""), text);
    }
  }
}

async function withChat(context, base, label, run) {
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  page.on("pageerror", error => report.errors.push(error.message));
  try {
    await page.goto(base + "/?session=platform", { waitUntil: "domcontentloaded" });
    await page.locator(".transcript-rows").getByText("Local session ready", { exact: true }).waitFor();
    const selected = page.locator('[data-row-key="session:pinned:platform"]');
    await selected.getByText(title, { exact: true }).waitFor();
    assert.equal(await page.locator('[data-row-key$=":archived"]').count(), 0);
    const editor = page.locator(".chat-input-textarea:visible");
    await editor.waitFor();
    await run(page, editor);
    await page.screenshot({ path: join(out, label + ".png") });
  } catch (error) {
    await page.screenshot({ path: join(out, label + "-failure.png") });
    throw error;
  } finally {
    await page.close();
  }
}

async function expectDraft(page, text) {
  await page.waitForFunction(text => document.querySelector(".chat-input-textarea")?.value === text, text);
}

async function step(context, base, i) {
  if (i === 1) {
    await initialize(base);
    report.initial = await state(base);
    const initial = await context.newPage();
    await initial.goto(base + "/api/home");
    await initial.evaluate(({ unread, preference, choice }) => {
      localStorage.setItem(unread, JSON.stringify({ unread: Date.now() }));
      localStorage.setItem(preference, choice);
    }, { unread, preference, choice });
    await initial.close();
  }
  assert.deepEqual(await state(base), report.initial);
  persisted(i - 1);
  await withChat(context, base, "stage-" + i, async (page, editor) => {
    const transcript = page.locator(".transcript-rows");
    const message = text => transcript.getByText(text, { exact: true });
    await page.locator('[data-row-key$=":unread"] .session-tree-unread').first().waitFor();
    await expectDraft(page, i === 1 ? "" : note(i - 1));
    assert.equal(await page.evaluate(key => localStorage.getItem(key), preference), choice);
    for (let j = 1; j < i; j++) {
      assert.equal(await message(prompt(j)).count(), 1);
      assert.equal(await message(answer(j)).count(), 1);
    }
    model.reply(answer(i));
    await editor.fill(prompt(i));
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await message(answer(i)).waitFor();
    await page.getByRole("button", { name: "Stop", exact: true }).waitFor({ state: "hidden" });
    assert.equal(await message(prompt(i)).count(), 1);
    assert.equal(await message(answer(i)).count(), 1);
    await editor.fill(note(i));
    await page.waitForFunction(([key, text]) => JSON.parse(localStorage.getItem(key) || "null")?.text === text, [draft, note(i)]);
    assert.equal(report.calls.length, i);
    persisted(i);
    report.checkpoints.push({ step: i, prompt: prompt(i), reply: answer(i), draft: note(i) });
  });
  console.log("Verified stage", i);
}

async function movedPort(context, stablePort) {
  const blocker = await reserve(stablePort);
  try {
    const alternate = await reserve();
    await alternate.release();
    await installed(next, alternate.port, async base => {
      await withChat(context, base, "other-port", async (page, editor) => {
        assert.equal(await editor.inputValue(), "");
        assert.equal(await page.evaluate(key => localStorage.getItem(key), draft), null);
        assert.deepEqual(await state(base), report.initial);
        persisted(4);
      });
    });
    report.draftNotSharedAcrossPorts = true;
  } finally {
    await blocker.release();
  }
}

let browser;
try {
  seed();
  await connectModel(model.provider, home);
  browser = await chromium.launch({ channel: "chrome" });
  report.chrome = browser.version();
  const context = await browser.newContext({ viewport, locale: "en-US", reducedMotion: "reduce" });
  const stable = await reserve();
  await stable.release();
  for (const [index, target] of [old, next, old, next].entries()) {
    await installed(target, stable.port, base => step(context, base, index + 1));
  }
  if (withoutComponents) {
    await installed(realpathSync(withoutComponents), stable.port, async base => {
      assert.deepEqual((await json(base, "/api/components")).components, []);
      await withChat(context, base, "without-components", async page => {
        await expectDraft(page, note(4));
        assert.equal(await page.evaluate(key => localStorage.getItem(key), preference), choice);
        assert.equal(await page.getByRole("button", { name: /^Quick rewrite/ }).count(), 0);
        persisted(4);
      });
      report.absentComponentDataKept = true;
    });
  }
  await movedPort(context, stable.port);
  await installed(next, stable.port, async base => {
    await withChat(context, base, "original-port", async page => {
      await expectDraft(page, note(4));
      assert.equal(await page.evaluate(key => localStorage.getItem(key), preference), choice);
      await page.locator('[data-row-key$=":unread"] .session-tree-unread').first().waitFor();
      assert.deepEqual(await state(base), report.initial);
      persisted(4);
    });
    report.originalDraftRecovered = true;
    await checkBrowserMigration({ browser, base });
    report.importRetryVerified = true;
  });
  assert.deepEqual(report.errors, []);
  assert.equal(model.queue.length, 0);
  assert.equal(report.calls.length, 4);
  persisted(4);
  report.passed = true;
  console.log("PASS: four durable turns, same-origin recovery and pending-only import");
} catch (error) {
  report.failure = String(error);
  throw error;
} finally {
  await browser?.close();
  model.provider.close();
  model.provider.closeAllConnections();
  report.finished = new Date().toISOString();
  writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2) + "\n");
  log.end();
  rmSync(home, { recursive: true, force: true });
}

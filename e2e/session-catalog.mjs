// Run the installed CLI twice against a private agent directory. Only the
// session index is discarded between starts, after the first process exits.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { testEnvironment, withProductionCli } from "../tests/production-cli.mjs";

const target = resolve(process.env.E2E_SERVER_DIR || resolve(import.meta.dirname, ".."));
const build = readFileSync(join(target, ".next/BUILD_ID"), "utf8").trim();
const directory = resolve(import.meta.dirname, "../test-results/p1-4/demo");
mkdirSync(directory, { recursive: true });
const artifacts = mkdtempSync(join(directory, "run-"));
function report(message) {
  console.log(message);
  appendFileSync(join(artifacts, "result.log"), message + "\n");
}
report(`Session catalog run ${build} ${artifacts}`);

const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-catalog-")));
const project = join(home, "project");
const agent = join(home, "agent");
const sessions = join(agent, "sessions", "catalog");
const index = join(agent, "pi-web-desktop-session-index.json");
const stateFile = join(agent, "pi-web-desktop-session-state.json");
const statePath = "/api/sessions/ui-state";
const query = "lighthouse";
const external = "catalog-external";
const other = "catalog-other";
const newName = "Coastal surveys";
const appended = "Please check the lighthouse records.";
const transcript = id => join(sessions, `2025-01-01T00-00-00-000Z_${id}.jsonl`);
const screenshot = (page, name) => page.screenshot({ path: join(artifacts, name + ".png") });

function seed(id, timestamp, question, answer) {
  const bytes = [
    { type: "session", version: 3, id, timestamp, cwd: project },
    { type: "model_change", id: "model", parentId: null, timestamp, provider: "e2e", modelId: "local" },
    // Opening an older session without this entry makes pi append it on resume.
    { type: "thinking_level_change", id: "level", parentId: "model", timestamp, thinkingLevel: "off" },
    { type: "message", id: "question", parentId: "level", timestamp, message: { role: "user", content: [{ type: "text", text: question }] } },
    { type: "message", id: "reply", parentId: "question", timestamp,
      message: { role: "assistant", provider: "e2e", model: "local", content: [{ type: "text", text: answer }] } },
  ].map(entry => JSON.stringify(entry) + "\n").join("");
  writeFileSync(transcript(id), bytes);
  return bytes;
}

function appendFromPi(original) {
  const file = transcript(external);
  const entryId = execFileSync(process.execPath, ["--input-type=module", "-e", `
    import { SessionManager } from "@earendil-works/pi-coding-agent";
    const [path, content] = process.argv.slice(1);
    const session = SessionManager.open(path);
    process.stdout.write(session.appendMessage({ role: "user", content, timestamp: Date.now() }));
  `, file, appended], { cwd: target, env: testEnvironment(home), encoding: "utf8", timeout: 20000 });
  const bytes = readFileSync(file, "utf8");
  assert.ok(bytes.startsWith(original));
  const entry = JSON.parse(bytes.slice(original.length));
  assert.equal(entry.id, entryId);
  assert.equal(entry.parentId, "reply");
  assert.equal(entry.message.content, appended);
  return { entryId, bytes };
}

async function json(response) {
  assert.equal(response.status(), 200, response.url());
  return response.json();
}

function hits({ results, truncated }) {
  assert.equal(truncated, false);
  return results.map(({ session, entryId, blockIndex, match }) => [session.id, entryId, blockIndex, match]);
}

async function checkSearch(page, base, original) {
  const get = path => page.request.get(base + path).then(json);
  const list = async () => (await get("/api/sessions?force=1")).sessions;
  const ids = rows => rows.map(row => row.id);
  assert.deepEqual(ids(await list()), [other, external]);
  const otherHit = [other, "reply", 0, query];
  assert.deepEqual(hits(await get("/api/sessions/search?q=" + query)), [otherHit]);
  await page.goto(base + "/?session=" + other);
  const toggle = page.locator('button[aria-controls="session-search-input"]');
  await toggle.waitFor();
  const { entryId, bytes } = appendFromPi(original);
  const rows = await list();
  assert.deepEqual(ids(rows), [external, other]);
  const response = page.waitForResponse(r => r.url() === base + "/api/sessions/search?q=" + query);
  await toggle.click();
  await page.locator("#session-search-input").fill(query);
  const expected = [[external, entryId, 0, query], otherHit];
  assert.deepEqual(hits(await json(await response)), expected);
  const choices = page.locator("#session-sidebar-panel-sessions button:has(mark)");
  await choices.nth(1).waitFor();
  assert.equal(await choices.count(), 2);
  assert.match(await choices.first().innerText(), /Please check the lighthouse records/);
  await screenshot(page, "results");
  report(`PASS: external pi append moved ${external} to first place, search hits ${JSON.stringify(expected)}`);

  const opened = page.waitForResponse(r => {
    const url = new URL(r.url());
    return url.pathname === "/api/sessions/" + external && url.searchParams.get("force") === "1";
  });
  await choices.first().click();
  assert.deepEqual((await json(await opened)).context.entryIds, ["question", "reply", entryId]);
  await page.waitForURL(url => url.searchParams.get("session") === external);
  await page.locator(`[data-entry-id="${entryId}"]`).filter({ hasText: appended }).first().waitFor();
  await screenshot(page, "jump");
  report(`PASS: Chrome opened ${external} at entry ${entryId}, history contains one copy of the added message`);
  return { expected, bytes, key: rows[0].projectKey };
}

const group = page => page.locator("#session-sidebar-panel-sessions .session-tree-group");
const row = (page, section) => page.locator(`[data-row-key="session:${section}:${other}"]`);
async function checkWrites(context, base, key) {
  assert.ok(key);
  const [pin, rename] = await Promise.all([context.newPage(), context.newPage()]);
  await Promise.all([pin, rename].map(async page => {
    await page.goto(base + "/?session=" + external);
    await row(page, "group").waitFor();
  }));
  await group(rename).locator(".session-tree-group-toggle").click({ button: "right" });
  await rename.getByRole("menuitem", { name: /^Rename/ }).click();
  const name = rename.getByRole("textbox", { name: "Project name" });
  await name.fill(newName);
  await row(pin, "group").click({ button: "right" });

  // Neither tab may receive a successful write until both have submitted.
  const release = Promise.withResolvers();
  const action = request => request.method() === "POST" && request.url() === base + statePath && request.postDataJSON().action;
  await context.route(base + statePath, async route => {
    if (["set", "rename-project"].includes(action(route.request()))) await release.promise;
    await route.continue();
  });
  const readState = async () => (await json(await context.request.get(base + statePath))).state;
  let before, pinRequest, renameRequest;
  try {
    [pinRequest, renameRequest] = await Promise.all([
      pin.waitForRequest(r => action(r) === "set"),
      rename.waitForRequest(r => action(r) === "rename-project"),
      pin.getByRole("menuitem", { name: /^Pin/ }).click(),
      name.press("Enter"),
    ]);
    // Initial reads and order updates are serialized ahead of each tab's
    // edit. Capture the revision only once those writes have completed.
    before = await readState();
    assert.ok(before.readAt?.[external]);
    assert.ok(before.projectOrder.includes(key));
  } finally {
    release.resolve();
  }
  const writes = await Promise.all([pinRequest, renameRequest].map(request => request.response().then(json)));
  const revisions = writes.map(({ state }) => state.revision).sort((a, b) => a - b);
  assert.deepEqual(revisions, [before.revision + 1, before.revision + 2]);
  const state = await readState();
  assert.equal(state.revision, before.revision + 2);
  assert.ok(state.sessions[other].pinnedAt);
  assert.equal(state.projectNames[key], newName);
  assert.deepEqual(state.readAt, before.readAt);
  assert.deepEqual(JSON.parse(readFileSync(stateFile, "utf8")), state);
  report(`PASS: two tabs pinned ${other} and renamed the project, revisions ${before.revision} → ${revisions.join(" → ")}`);
  return state;
}

async function waitForIndex() {
  const until = Date.now() + 15000;
  while (!existsSync(index) && Date.now() < until) await delay(100);
  assert.ok(existsSync(index), "session index was not persisted");
}

const log = createWriteStream(join(artifacts, "server.log"));
async function run(check) {
  return withProductionCli(target, home, async base => {
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const context = await browser.newContext({ viewport: { width: 1400, height: 850 }, locale: "en-US" });
      context.setDefaultTimeout(15000);
      context.on("response", async response => {
        if (response.request().method() !== "POST" || response.url() !== base + statePath) return;
        const { action } = response.request().postDataJSON();
        const revision = (await response.json().catch(() => ({}))).state?.revision;
        report(`UI ${action} HTTP ${response.status()} revision ${revision}`);
      });
      try {
        const result = await check(context, base);
        await waitForIndex();
        return result;
      } catch (error) {
        for (const [i, page] of context.pages().entries()) await screenshot(page, "failure-" + i).catch(() => {});
        throw error;
      }
    } finally {
      await browser.close();
    }
  }, log);
}

try {
  mkdirSync(project);
  mkdirSync(sessions, { recursive: true });
  writeFileSync(join(agent, "models.json"), JSON.stringify({ providers: {
    e2e: { baseUrl: "http://127.0.0.1:9/v1", api: "openai-completions", apiKey: "fixture", models: [{ id: "local", name: "Local fixture" }] },
  } }));
  const original = seed(external, "2025-01-01T00:00:00Z", "Study the coast", "I found a map.");
  const untouched = seed(other, "2025-01-02T00:00:00Z", "Plan the trip", "Visit the lighthouse first.");
  const { expected, bytes, state } = await run(async (context, base) => {
    const page = await context.newPage();
    const result = await checkSearch(page, base, original);
    await page.close();
    return { ...result, state: await checkWrites(context, base, result.key) };
  });
  unlinkSync(index);
  await run(async (context, base) => {
    const page = await context.newPage();
    await page.goto(base + "/?session=" + external);
    await row(page, "pinned").waitFor();
    await group(page).getByText(newName, { exact: true }).waitFor();
    assert.deepEqual(hits(await json(await page.request.get(base + "/api/sessions/search?q=" + query))), expected);
    assert.deepEqual((await json(await page.request.get(base + statePath))).state, state);
    await screenshot(page, "reopened");
  });
  assert.deepEqual(JSON.parse(readFileSync(stateFile, "utf8")), state);
  assert.equal(readFileSync(transcript(external), "utf8"), bytes);
  assert.equal(readFileSync(transcript(other), "utf8"), untouched);
  report("PASS: after index removal and restart, hits, pin, name, read times, revision and both transcripts are intact");
} finally {
  log.end();
  rmSync(home, { recursive: true, force: true });
}

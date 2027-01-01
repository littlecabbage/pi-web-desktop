// Run against a disposable production package. Chrome drives the existing editor;
// a second process uses the same installation's pi write tool without a model.
import { repositoryRoot } from "../helpers/paths.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, createWriteStream, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { encodeFilePathForApi } from "../../packages/contracts/src/file-paths.ts";
import { productionBuild, testEnvironment, withProductionCli } from "../production-cli.mjs";
import { showSidebarFiles } from "./sidebar.mjs";

const target = resolve(process.env.E2E_SERVER_DIR || repositoryRoot);
const build = productionBuild(target);
const directory = join(repositoryRoot, "test-results/p1-3/demo");
mkdirSync(directory, { recursive: true });
const artifacts = mkdtempSync(join(directory, "run-"));
function report(message) {
  console.log(message);
  appendFileSync(join(artifacts, "result.log"), message + "\n");
}
report(`File access run ${build} ${artifacts}`);
const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-file-access-")));
const project = join(home, "project");
const agent = join(home, "agent");
const outside = join(home, "other", "read-only-name.txt");
const name = "记录 [1].txt";
const original = "Initial text";
const draft = "Keep this unsaved draft";
const toolText = "Written by pi";
const env = testEnvironment(home);
function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
}

function seed() {
  mkdirSync(project);
  mkdirSync(join(home, "other"));
  mkdirSync(agent);
  writeFileSync(join(agent, "models.json"), JSON.stringify({ providers: {
    e2e: { baseUrl: "http://127.0.0.1:9/v1", api: "openai-completions", apiKey: "fixture", models: [{ id: "local", name: "Local fixture" }] },
  } }));
  writeFileSync(outside, "Not shared");
  writeFileSync(join(project, name), original);
  git(project, "init", "-q", "-b", "main");
  git(project, "add", "--", name);
  git(project, "-c", "user.name=Local", "-c", "user.email=local@example.invalid", "commit", "-qm", "Fixture");
}

async function check(page, base) {
  const screenshot = file => page.screenshot({ path: join(artifacts, file + ".png") });
  const post = path => page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === path);
  const mounted = page.waitForResponse(r => new URL(r.url()).pathname === "/api/sessions");
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await mounted;
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Select directory" });
  await picker.locator("input.directory-picker-path").fill(project);
  const validated = post("/api/cwd/validate");
  await picker.getByRole("button", { name: "Select this folder" }).click();
  const selection = await validated;
  assert.equal((await selection.json()).cwd, project);
  await showSidebarFiles(page);
  const files = page.locator("#session-sidebar-panel-files");
  await files.getByTitle(join(project, name), { exact: true }).waitFor();
  await screenshot("project");
  report("PASS: Chrome selected the temporary project");

  const composer = page.locator(".chat-input-textarea:visible");
  const completion = page.waitForResponse(r => new URL(r.url()).pathname === "/api/file-index/browse");
  await composer.fill("@../other/");
  const listing = await completion;
  const listed = await listing.json();
  assert.deepEqual(listed.entries, [{ path: "../other/read-only-name.txt", isDir: false }]);
  const refused = await page.request.get(base + "/api/files/" + encodeFilePathForApi(outside) + "?type=read");
  assert.equal(refused.status(), 403);
  assert.deepEqual(await refused.json(), { error: "Access denied" });
  await page.getByText(/read-only-name\.txt/).first().waitFor();
  await screenshot("completion");
  await composer.fill("");
  report("PASS: @ completion lists the sibling file by name, reading its contents returns 403");

  await files.locator(".project-picker button[aria-haspopup]").last().click();
  await page.getByRole("menuitem", { name: "New worktree…", exact: true }).click();
  const branch = "file-check";
  await page.locator(".sidebar-worktree-input").fill(branch);
  const created = post("/api/worktrees");
  await page.locator(".sidebar-worktree-create").click();
  const response = await created;
  assert.equal(response.status(), 200);
  const worktree = join(project + "-worktrees", branch);
  assert.equal((await response.json()).path, worktree);
  assert.equal(git(worktree, "branch", "--show-current"), branch);
  const file = join(worktree, name);
  const apiPath = "/api/files/" + encodeFilePathForApi(file);
  const matches = type => url => url.pathname === apiPath && url.searchParams.get("type") === type;
  const read = page.waitForResponse(r => matches("read")(new URL(r.url())));
  await files.getByTitle(file, { exact: true }).click();
  const opened = await read;
  const snapshot = await opened.json();
  assert.equal(snapshot.content, original);
  assert.equal(snapshot.edit.editable, true);
  const viewer = page.locator("[data-workspace-viewer]:visible");
  await viewer.getByText(original, { exact: true }).waitFor();
  await screenshot("worktree");
  report("PASS: the new Git worktree opens its authorized file in Chrome");

  await viewer.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = viewer.locator("textarea.file-text-editor");
  await editor.fill(draft);
  // A fast watch refresh disables Save. Hold only the background reread so the
  // editor submits its original revision after pi has written the new one.
  const refresh = Promise.withResolvers();
  await page.route(matches("read"), async route => {
    await refresh.promise;
    await route.continue();
  });
  const save = viewer.getByRole("button", { name: "Save", exact: true });
  try {
    execFileSync(process.execPath, ["--input-type=module", "-e", `
      import { createWriteTool } from "@earendil-works/pi-coding-agent";
      const [cwd, path, content] = process.argv.slice(1);
      await createWriteTool(cwd).execute("external-write", { path, content });
    `, worktree, name, toolText], { cwd: target, env, timeout: 15000 });
    assert.equal(readFileSync(file, "utf8"), toolText);
    const [conflict] = await Promise.all([page.waitForResponse(r => matches("write")(new URL(r.url()))), save.click()]);
    assert.deepEqual(conflict.request().postDataJSON(), { text: draft, base: snapshot.edit.sha256 });
    assert.equal(conflict.status(), 409);
    assert.deepEqual(await conflict.json(), { error: "The file changed on disk" });
    await viewer.getByText("The file changed on disk.", { exact: true }).waitFor();
  } finally {
    refresh.resolve();
  }
  assert.equal(await editor.inputValue(), draft);
  assert.ok(await save.isDisabled());
  assert.equal(readFileSync(file, "utf8"), toolText);
  assert.equal(readFileSync(join(project, name), "utf8"), original);
  await screenshot("conflict");
  report("PASS: pi write wins, Save returns 409, the editor retains its draft and the original checkout is untouched");
}

const log = createWriteStream(join(artifacts, "server.log"));
try {
  seed();
  await withProductionCli(target, home, async base => {
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const page = await browser.newPage({ viewport: { width: 1400, height: 850 }, locale: "en-US" });
      page.setDefaultTimeout(12000);
      await check(page, base).catch(async error => {
        await page.screenshot({ path: join(artifacts, "failure.png") }).catch(() => {});
        throw error;
      });
    } finally {
      await browser.close();
    }
  }, log);
} finally {
  log.end();
  rmSync(home, { recursive: true, force: true });
}

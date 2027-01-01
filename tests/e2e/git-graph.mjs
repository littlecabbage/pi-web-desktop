// node tests/e2e/git-graph.mjs <installed baseline> <installed candidate>
// node tests/e2e/git-graph.mjs --present <installed candidate>
// node tests/e2e/git-graph.mjs --absent <installed package without git-graph>
import { repositoryRoot } from "../helpers/paths.mjs";
import assert from "node:assert/strict";
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { cpus, loadavg, platform, release, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { chromium } from "playwright";
import { createHistory, git } from "../../core/test/git-repository.mjs";
import { productionBuild, withProductionCli } from "../production-cli.mjs";
import { monitorWorkspace, openFixtureChat, seedWorkspace, session } from "./web-workspace.mjs";
import { showSidebarFiles, showSidebarSessions } from "./sidebar.mjs";

const absent = process.argv[2] === "--absent";
const baseline = absent || process.argv[2] === "--present" ? null : realpathSync(process.argv[2]);
const candidate = realpathSync(process.argv[3]);
assert.notEqual(candidate, baseline);
const root = join(repositoryRoot, "test-results/p8/git-graph");
mkdirSync(root, { recursive: true });
const dir = mkdtempSync(join(root, absent ? "absent-" : "graph-"));
console.error("Git graph evidence", dir);
const log = createWriteStream(join(dir, "server.log"));
const temp = realpathSync(mkdtempSync(join(tmpdir(), "pi-graph-")));
const report = {
  absent, node: process.version, os: platform() + " " + release(), arch: process.arch, cpus: cpus().length, load: loadavg(),
  builds: [baseline, candidate].filter(Boolean).map(pkg => productionBuild(pkg)),
  rounds: baseline ? 30 : 0, warmups: baseline ? 1 : 0, errors: [], checks: [],
};
const button = (node, name) => node.getByRole("button", { name, exact: true });
const capture = (page, name) => page.screenshot({ path: join(dir, name + ".png") });
const isHistory = url => new URL(url).pathname === "/api/git/log";
const rail = page => page.locator("[data-desktop-files]");
const graph = page => rail(page).locator('section[aria-label="Graph"], section[aria-label="Git Graph"]');

function seed(name) {
  const home = join(temp, name);
  const file = seedWorkspace(home);
  const project = dirname(file);
  createHistory(project);
  const other = join(home, "other-project");
  mkdirSync(other);
  git(other, "init", "--quiet", "--initial-branch=other");
  git(other, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "--allow-empty", "-qm", "Separate history");
  const timestamp = "2026-08-22T00:00:00.000Z";
  const entries = [
    { type: "session", id: "secondary", version: 3, timestamp, cwd: other },
    { type: "message", id: "u", parentId: null, timestamp, message: { role: "user", content: "Secondary project" } },
    { type: "message", id: "a", parentId: "u", timestamp, message: { role: "assistant", provider: "e2e", model: "local", content: "Another checkout" } },
  ];
  writeFileSync(join(home, "agent/sessions/demo/2026-08-22T00-00-00-000Z_secondary.jsonl"),
    entries.map(item => JSON.stringify(item)).join("\n") + "\n");
  return { home, project, other, file };
}

async function connect(browser, base, fixture) {
  const page = await browser.newPage({ viewport: { width: 1680, height: 1440 }, locale: "en-US", reducedMotion: "reduce" });
  monitorWorkspace(page, report.errors);
  const history = [];
  page.on("request", request => {
    if (isHistory(request.url())) history.push(request.url());
  });
  await openFixtureChat(page, base);
  await showSidebarFiles(page);
  assert.deepEqual(history, [], "the Files view must not load Git history");
  return { ...fixture, page, base, history };
}

// Both timestamps are in the same foreground tab, from its click event to
// the first animation frame with the entire history page and its merge drawn.
async function openGraph({ page, project }) {
  await page.bringToFront();
  await showSidebarFiles(page);
  await graph(page).waitFor({ state: "detached" });
  const legacy = await button(rail(page), "Git").isVisible();
  const expected = legacy ? 20 : 50;
  const git = button(rail(page), legacy ? "Git" : "Graph");
  await git.evaluate((el, count) => {
    window.graphMs = null;
    el.addEventListener("click", () => {
      const start = performance.now();
      function check() {
        const graph = document.querySelector('section[aria-label="Graph"], section[aria-label="Git Graph"]');
        if (graph?.checkVisibility() && graph.querySelectorAll("svg circle:last-of-type").length === count &&
            graph.querySelector("[data-head] svg path")) {
          window.graphMs = performance.now() - start;
          return;
        }
        requestAnimationFrame(check);
      }
      requestAnimationFrame(check);
    }, { once: true, capture: true });
  }, expected);
  const [response] = await Promise.all([page.waitForResponse(r => isHistory(r.url())), git.click()]);
  const url = new URL(response.url());
  assert.equal(url.searchParams.get("limit"), String(expected));
  assert.equal(url.searchParams.get("cwd"), project);
  assert.equal(response.status(), 200);
  const { commits } = await response.json();
  assert.equal(commits.length, expected);
  assert.equal(commits[0].parents.length, 2);
  const ms = await (await page.waitForFunction(() => window.graphMs)).jsonValue();
  await graph(page).getByText("Merge topic", { exact: true }).waitFor();
  return ms;
}

function distribution(samplesMs) {
  const sorted = samplesMs.toSorted((a, b) => a - b);
  const mid = sorted.length / 2;
  return {
    count: sorted.length, min: sorted[0], max: sorted.at(-1),
    median: (sorted[mid - 1] + sorted[mid]) / 2, p95: sorted[Math.ceil(sorted.length * 0.95) - 1], samplesMs,
  };
}

async function measure(before, after) {
  const samples = [[], []];
  for (let round = 0; round <= report.rounds; round++) {
    for (const [side, instance] of [before, after].entries()) {
      const ms = await openGraph(instance);
      if (round) samples[side].push(ms);
      else await capture(instance.page, side ? "candidate" : "baseline");
    }
  }
  const [base, candidate] = samples.map(distribution);
  const deltaMs = candidate.p95 - base.p95;
  const limitMs = Math.max(20, base.p95 * 0.10);
  report.graph = { base, candidate, deltaMs, limitMs, T: deltaMs <= limitMs };
}

async function switchSession(page, id, cwd) {
  await showSidebarSessions(page);
  const sessions = page.locator("#session-sidebar-panel-sessions");
  const row = sessions.locator('a.session-tree-main[href="?session=' + id + '"]');
  if (!await row.isVisible()) {
    const group = sessions.getByTitle(cwd, { exact: true }).and(sessions.locator(".session-tree-group-toggle"));
    if (await group.getAttribute("aria-expanded") !== "true") await group.click();
  }
  await row.click();
  await page.waitForURL(url => url.searchParams.get("session") === id);
  await row.and(sessions.locator('[aria-current="true"]')).waitFor();
}

async function switchProject({ page, project, other }) {
  await switchSession(page, "secondary", other);
  await showSidebarFiles(page);
  const [response] = await Promise.all([
    page.waitForResponse(r => isHistory(r.url()) && new URL(r.url()).searchParams.get("cwd") === other),
    button(rail(page), "Graph").click(),
  ]);
  assert.equal(response.status(), 200);
  await graph(page).getByText("Separate history", { exact: true }).waitFor();
  assert.equal(await graph(page).locator("svg circle:last-of-type").count(), 1);
  assert.equal(await graph(page).getByText("Merge topic", { exact: true }).count(), 0);
  await capture(page, "other-project");
  await switchSession(page, session, project);
  await showSidebarFiles(page);
  report.checks.push("switch-project");
}

async function disable(page) {
  await button(page, "Settings").click();
  const nav = page.getByRole("navigation", { name: "Settings", exact: true });
  await button(nav, "General").click();
  const toggle = page.getByRole("switch", { name: "git-graph", exact: true });
  assert.equal(await toggle.isChecked(), true);
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith("/api/components") && r.request().method() === "PUT"), toggle.click(),
  ]);
  assert.equal(response.status(), 200);
  await page.getByRole("switch", { name: "git-graph", exact: true, checked: false, disabled: false }).waitFor();
  await capture(page, "disabled");
  await page.keyboard.press("Escape");
  await nav.waitFor({ state: "detached" });
  await graph(page).waitFor({ state: "detached" });
}

async function checkGraphSizing(page) {
  const heights = await graph(page).evaluate((section) => {
    const root = document.documentElement;
    const offset = root.style.getPropertyValue("--ui-font-size-offset");
    const width = section.style.width;
    try {
      section.style.width = "240px";
      return [-2, 0, 4].map((size) => {
        root.style.setProperty("--ui-font-size-offset", size + "px");
        const buttons = [...section.querySelectorAll("button")];
        const cells = buttons.map((row) => row.querySelector("svg").getBoundingClientRect());
        if (buttons.some((row) => row.scrollWidth > row.clientWidth || row.scrollHeight > row.clientHeight)) {
          throw new Error("A graph row overflowed the narrow rail");
        }
        if (cells.some((cell, i) => i && Math.abs(cell.top - cells[i - 1].bottom) > 0.5)) {
          throw new Error("Git lanes no longer meet between rows");
        }
        return cells[0].height;
      });
    } finally {
      root.style.setProperty("--ui-font-size-offset", offset);
      section.style.width = width;
    }
  });
  assert.ok(heights[2] > heights[1] && heights[1] > heights[0], "lanes follow UI font size");
  report.checks.push("continuous-lanes-at-12-14-18px");
}

async function verifyFiles(instance) {
  const { page, base, file, project, history } = instance;
  const input = page.locator(".chat-input-textarea:visible");
  await input.fill("Keep my chat draft");
  const files = rail(page);
  await files.getByTitle(file.replaceAll("\\", "/"), { exact: true }).click();
  const viewer = page.locator("[data-workspace-viewer]:visible");
  await button(viewer, "Edit").click();
  const editor = viewer.locator("textarea.file-text-editor");
  const draft = "Unsaved file draft";
  await editor.fill(draft);
  const original = await editor.elementHandle();
  await button(files, "Changes").click();
  const status = files.locator(".file-tree-row").filter({ hasText: "note.txt" }).getByTitle("Untracked", { exact: true });
  await status.waitFor();
  if (!absent) {
    await openGraph(instance);
    await checkGraphSizing(page);
    const head = graph(page).getByRole("button").filter({ hasText: "Merge topic" });
    await head.hover();
    const tip = page.getByRole("tooltip");
    await tip.getByText("test@example.invalid", { exact: true }).waitFor();
    const hash = git(project, "rev-parse", "HEAD");
    await tip.getByText(hash, { exact: true }).waitFor();
    assert.equal(await head.getAttribute("aria-describedby"), await tip.getAttribute("id"));
    // Intercept the write so that the test leaves the system clipboard intact.
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async text => { window.copied = text; } } });
    });
    await head.click();
    await head.getByText("Copied " + hash.slice(0, 7), { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.copied), hash);
    report.checks.push("merge-graph", "commit-tooltip", "copy-full-hash-via-stub");
    await capture(page, "before-disable");
    await page.keyboard.press("Escape");
    await tip.waitFor({ state: "detached" });
    const next = graph(page).getByRole("button").nth(1);
    await page.keyboard.press("Tab");
    await tip.waitFor();
    assert.equal(await next.getAttribute("aria-describedby"), await tip.getAttribute("id"));
    await page.keyboard.press("Escape");
    await tip.waitFor({ state: "detached" });
    assert.equal(await next.evaluate(node => node === document.activeElement), true);
    await disable(page);
    report.checks.push("disable");
  }
  const before = absent ? 0 : history.length;
  assert.equal(await button(files, "Graph").count(), 0);
  await button(files, "Changes").click();
  assert.equal(await editor.evaluate((node, previous) => node === previous, original), true);
  assert.equal(await editor.inputValue(), draft);
  assert.equal(await input.inputValue(), "Keep my chat draft");
  assert.equal(readFileSync(file, "utf8"), "Local workspace file\n");
  await status.waitFor();
  assert.equal(await graph(page).count(), 0);
  await capture(page, "drafts-and-status");

  await button(viewer, "Save").click();
  await editor.waitFor({ state: "detached" });
  assert.equal(readFileSync(file, "utf8"), draft);
  await showSidebarFiles(page);
  await files.getByTitle(file.replaceAll("\\", "/"), { exact: true }).waitFor();
  await button(files, "Changes").click();
  await status.waitFor();
  await button(viewer, "Diff").click();
  await viewer.locator(".file-diff-view").filter({ hasText: draft }).waitFor();
  await capture(page, "diff-without-graph");

  await page.reload({ waitUntil: "domcontentloaded" });
  await showSidebarFiles(page);
  await files.getByTitle(file.replaceAll("\\", "/"), { exact: true }).waitFor();
  await button(files, "Changes").click();
  await status.waitFor();
  const list = await (await page.request.get(base + "/api/components")).json();
  const component = list.components.find(item => item.id === "git-graph");
  if (absent) assert.equal(component, undefined);
  else assert.equal(component.enabled, false);
  const response = await page.request.get(base + "/api/git/log?cwd=" + encodeURIComponent(project) + "&limit=20");
  assert.equal(response.status(), 200);
  assert.equal((await response.json()).commits.length, 20);
  assert.equal(await graph(page).count(), 0);
  report.historyReadsWithoutGraph = history.slice(before);
  assert.deepEqual(report.historyReadsWithoutGraph, []);
  report.checks.push("file-draft", "chat-draft", "git-status", "save", "diff", "reload", "independent-history");
}

let browser;
try {
  const after = seed("candidate");
  browser = await chromium.launch({ channel: "chrome" });
  report.chrome = browser.version();
  await withProductionCli(candidate, after.home, async base => {
    const instance = await connect(browser, base, after);
    try {
      if (baseline) {
        const before = seed("baseline");
        await withProductionCli(baseline, before.home, async url => {
          const reference = await connect(browser, url, before);
          try { await measure(reference, instance); }
          finally { await reference.page.close(); }
        }, log);
      }
      if (!absent) {
        if (!baseline) await openGraph(instance);
        await switchProject(instance);
      }
      await verifyFiles(instance);
      if (baseline) assert.ok(report.graph.T, "Git graph p95 regression");
      assert.deepEqual(report.errors, []);
    } catch (error) {
      await capture(instance.page, "failure");
      throw error;
    }
  }, log);
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  report.errors.push(error.stack);
  throw error;
} finally {
  await browser?.close();
  log.end();
  writeFileSync(join(dir, "report.json"), JSON.stringify(report, null, 2) + "\n");
  rmSync(temp, { recursive: true, force: true });
}

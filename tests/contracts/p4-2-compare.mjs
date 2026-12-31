// node tests/contracts/p4-2-compare.mjs <installed CLI> <built and installed apps/server/dist>
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync,
} from "node:fs";
import { cpus, loadavg, platform, release, tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { withService } from "./standalone-server.mjs";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { createHistory, git } from "../../core/test/git-repository.mjs";
import { productionBuild, testEnvironment, withProductionCli } from "../production-cli.mjs";

const [baseline, candidate] = process.argv.slice(2).map(dir => realpathSync(dir));
const directory = resolve(import.meta.dirname, "../../test-results/p4-2");
mkdirSync(directory, { recursive: true });
const artifacts = mkdtempSync(join(directory, "run-"));
console.error("Independent server evidence", artifacts);
const log = createWriteStream(join(artifacts, "server.log"));
const fixture = realpathSync(mkdtempSync(join(tmpdir(), "pi-http-")));
const homes = ["baseline", "candidate"].map(side => join(fixture, side));
const repo = join(fixture, "project");
const plain = join(fixture, "not-git");
const empty = join(fixture, "empty");
const live = join(candidate, "server.mjs");
const report = {
  node: process.version, os: platform() + " " + release(), arch: process.arch, cpus: cpus().length, load: loadavg(),
  baseline: productionBuild(baseline),
  candidate: JSON.parse(readFileSync(join(candidate, "package.json"), "utf8")),
  warmups: 1, rounds: 30, errors: [],
};

function seed() {
  for (const path of [repo, empty, plain]) mkdirSync(path);
  createHistory(repo);
  git(empty, "init", "--quiet", "--initial-branch=main");
  for (const home of homes) {
    const agent = join(home, "agent");
    mkdirSync(join(agent, "sessions/demo"), { recursive: true });
    for (const [id, cwd] of [["platform", repo], ["plain", plain], ["empty", empty]]) {
      const timestamp = "2026-08-23T00:00:00.000Z";
      const session = [
        { type: "session", id, version: 3, timestamp, cwd },
        { type: "message", id: "u", parentId: null, timestamp, message: { role: "user", content: "Git history" } },
        { type: "message", id: "a", parentId: "u", timestamp, message: { role: "assistant", provider: "e2e", model: "local", content: "Ready" } },
      ];
      writeFileSync(join(agent, "sessions/demo/2026-08-23T00-00-00-000Z_" + id + ".jsonl"), session.map(e => JSON.stringify(e)).join("\n") + "\n");
    }
    writeFileSync(join(agent, "models.json"), JSON.stringify({
      providers: { e2e: { baseUrl: "http://127.0.0.1:9/v1", api: "openai-completions", apiKey: "fixture", models: [{ id: "local", name: "Local" }] } },
    }));
  }
}

async function withCandidate(run) {
  const env = { ...testEnvironment(homes[1]), NODE_ENV: "production" };
  assert.equal(existsSync(join(candidate, "node_modules/next")), false);
  const invalid = spawnSync(process.execPath, [live, "-p", "65536"], { cwd: candidate, env, timeout: 10000 });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr.toString(), /Port must be/);
  const unreadable = join(homes[1], "not-a-directory");
  writeFileSync(unreadable, "");
  // The service must now claim its writer lock before it can serve any requests.
  const denied = spawnSync(process.execPath, [live, "-p", "0"], {
    cwd: candidate, env: { ...env, PI_CODING_AGENT_DIR: unreadable }, timeout: 10000,
  });
  assert.equal(denied.status, 1);
  assert.match(denied.stderr.toString(), /ENOTDIR|EEXIST/);
  report.permissionsUnavailable = "startup rejected";
  if (process.platform !== "win32") env.PATH = homes[1] + delimiter + env.PATH;
  return withService(live, candidate, env, run, log);
}

function pathFor(cwd, limit) {
  const query = new URLSearchParams({ cwd });
  if (limit !== undefined) query.set("limit", String(limit));
  return "/api/git/log?" + query;
}

async function history(base, cwd, limit) {
  const response = await fetch(base + pathFor(cwd, limit), { signal: AbortSignal.timeout(10000) });
  const keys = ["content-type", "cache-control", "content-security-policy", "x-frame-options", "x-content-type-options"];
  const headers = Object.fromEntries(keys.map(key => [key, response.headers.get(key)]));
  return { status: response.status, headers, body: await response.json() };
}

// Older installations omitted the author email and capped the page at 60.
// The test repository has 65 commits from a single known author.
async function referenceHistory(base, cwd, limit) {
  const result = await history(base, cwd, limit);
  for (const commit of result.body.commits ?? []) commit.authorEmail ??= "test@example.invalid";
  return result;
}

async function contract(urls) {
  report.contracts = [];
  for (const [cwd, limit, status, count] of [
    ["relative", 20, 400], [fixture, 20, 403], [join(repo, "missing"), 20, 404],
    [repo, undefined, 200, 25], [repo, 20, 200, 20], [repo, 0, 200, 1], [repo, 100, 200, 65],
    [empty, 20, 200, 0], [plain, 20, 200, 0],
  ]) {
    const reference = await referenceHistory(urls[0], cwd, limit);
    const actual = await history(urls[1], cwd, limit);
    if (limit === 100 && reference.body.commits?.length === 60) {
      const { commits } = actual.body;
      assert.deepEqual({ ...actual, body: { ...actual.body, commits: commits.slice(0, 60) } }, reference);
      assert.deepEqual(commits.slice(60).map(commit => commit.subject), ["Commit 5", "Commit 4", "Commit 3", "Commit 2", "Commit 1"]);
      assert.ok(commits.every(commit => commit.authorEmail === "test@example.invalid"));
    } else {
      assert.deepEqual(actual, reference);
    }
    assert.equal(actual.status, status);
    if (status === 200) {
      assert.equal(actual.body.commits.length, count);
      assert.equal(actual.body.isGitRepository, cwd !== plain);
      if (cwd === repo) {
        assert.equal(actual.body.branch, "main");
        assert.equal(actual.body.commits[0].parents.length, 2);
      }
    }
    report.contracts.push({ cwd, limit, status, count, headers: actual.headers });
  }
  git(repo, "checkout", "-q", "--detach");
  const [a, b] = await Promise.all([referenceHistory(urls[0], repo, 20), history(urls[1], repo, 20)]);
  assert.deepEqual(a, b);
  assert.equal(a.body.branch, null);
  git(repo, "checkout", "-q", "main");
  report.detached = true;
  const missing = await fetch(urls[1] + "/api/test-stream");
  assert.equal(missing.status, 404);
  assert.ok((await missing.json()).error);
}

function distribution(samplesMs) {
  const sorted = samplesMs.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return {
    count: sorted.length, min: sorted[0], max: sorted.at(-1),
    median: sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle],
    p95: sorted[Math.ceil(0.95 * sorted.length) - 1], samplesMs,
  };
}

async function measure(urls, load) {
  const times = [[], []];
  let reference;
  for (let i = 0; i <= report.rounds; i++) {
    for (const [side, url] of urls.entries()) {
      const start = performance.now();
      const data = await load(url);
      const elapsed = performance.now() - start;
      reference ??= data;
      assert.deepEqual(data, reference);
      if (i) times[side].push(elapsed);
    }
  }
  const [base, candidate] = times.map(distribution);
  const deltaMs = candidate.p95 - base.p95;
  const thresholdMs = Math.max(20, base.p95 * 0.10);
  return { base, candidate, deltaMs, thresholdMs, T: deltaMs <= thresholdMs };
}

async function cancelGit(base) {
  if (process.platform === "win32") return { skipped: "POSIX named pipe" };
  const marker = join(homes[1], "git.pid");
  // Install the wrapper only after timing. Block real Git in a config read.
  const gitPath = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
  execFileSync("mkfifo", [join(homes[1], "pending")]);
  writeFileSync(join(homes[1], "git"), [
    "#!/bin/sh",
    'case " $* " in *" log "*)',
    '  echo "$$" > "$HOME/git.pid"',
    '  export GIT_CONFIG_GLOBAL="$HOME/pending" ;;',
    "esac",
    'exec "' + gitPath + '" "$@"',
  ].join("\n") + "\n", { mode: 0o755 });
  const abort = new AbortController();
  const pending = fetch(base + pathFor(repo, 20), { signal: abort.signal });
  const end = Date.now() + 4000;
  while (!existsSync(marker)) {
    assert.ok(Date.now() < end, "Git log did not start");
    await delay(20);
  }
  const pid = Number(readFileSync(marker, "utf8").trim());
  assert.ok(pid > 1);
  const command = execFileSync("ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" }).trim();
  assert.match(command, /git .* log /);
  const start = performance.now();
  abort.abort();
  await assert.rejects(pending, { name: "AbortError" });
  while (performance.now() - start < 3000) {
    try { process.kill(pid, 0); } catch (error) {
      assert.equal(error.code, "ESRCH");
      return { pid, command, exitedMs: performance.now() - start };
    }
    await delay(10);
  }
  throw new Error("Git child survived cancellation");
}

// Exercise the same terminal SSE handler behind both transports, without
// starting a terminal or exporting the test route in the Git-only server.
async function compareStream(baselineUrl) {
  const script = join(import.meta.dirname, "p4-2-stream.mjs");
  const env = { ...testEnvironment(homes[1]), NODE_ENV: "production" };
  return withService(script, resolve(import.meta.dirname, "../.."), env, async candidateUrl => {
    const urls = [baselineUrl, candidateUrl];
    const path = "/api/terminal/events";
    const listeners = async () => (await fetch(candidateUrl + "/api/test-listeners")).json();
    const probe = await fetch(candidateUrl + path + "?t=probe", { signal: AbortSignal.timeout(5000) });
    assert.equal(await listeners(), 1);
    await probe.body.cancel();
    const result = await measure(urls, async url => {
      const response = await fetch(url + path + "?t=p42", { signal: AbortSignal.timeout(5000) });
      assert.equal(response.headers.get("content-type"), "text/event-stream");
      const reader = response.body.getReader();
      let text = "";
      for (;;) {
        const { done, value } = await reader.read();
        assert.equal(done, false);
        text += new TextDecoder().decode(value);
        if (text.includes("data: ") && text.endsWith("\n\n")) break;
      }
      const event = JSON.parse(text.split("data: ")[1]);
      assert.deepEqual(event, { type: "missing", id: "p42" });
      void reader.cancel();
      return event;
    });
    const end = Date.now() + 3000;
    while (await listeners()) {
      assert.ok(Date.now() < end, "Page listeners survived stream cancellation");
      await delay(25);
    }
    return { ...result, probeListeners: 1, remainingListeners: 0 };
  }, log);
}

async function compareGraph(urls) {
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1680, height: 1440 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(10000);
  report.chrome = browser.version();
  report.graph = [];
  let target = urls[0];
  try {
    // Only the history read changes destination. All page assets and other
    // requests continue to use the installed application.
    await page.route("**/api/git/log?*", async intercept => {
      const url = new URL(intercept.request().url());
      const response = await page.request.get(target + url.pathname + url.search);
      await intercept.fulfill({ response });
    });
    await page.goto(urls[0] + "/?session=platform", { waitUntil: "domcontentloaded" });
    await page.locator(".chat-input-textarea:visible").waitFor();
    const show = page.getByRole("button", { name: "Show file panel", exact: true });
    if (await show.isVisible()) await show.click();
    const panel = page.locator("[data-desktop-files]");
    const open = panel.getByRole("button", { name: /^(Git|Graph)$/ });
    await open.waitFor();
    const limit = await panel.getByRole("button", { name: "Git", exact: true }).isVisible() ? 20 : 50;
    const graph = panel.locator('section[aria-label="Graph"], section[aria-label="Git Graph"]');
    for (const [index, url] of urls.entries()) {
      target = url;
      if (index) {
        await panel.getByRole("button", { name: "Files", exact: true }).click();
        await graph.waitFor({ state: "detached" });
      }
      const [response] = await Promise.all([
        page.waitForResponse(res => new URL(res.url()).pathname === "/api/git/log"),
        open.click(),
      ]);
      assert.equal(response.status(), 200);
      assert.equal(new URL(response.url()).searchParams.get("limit"), String(limit));
      await graph.getByText("Merge topic", { exact: true }).waitFor();
      const rows = await graph.locator("svg circle:last-of-type").count();
      const mergeEdges = await graph.locator("[data-head] svg > path").count();
      assert.equal(rows, limit);
      assert.ok(mergeEdges >= 1);
      report.graph.push({ url, rows, mergeEdges });
      await page.screenshot({ path: join(artifacts, index ? "candidate.png" : "baseline.png") });
    }
  } catch (error) {
    await page.screenshot({ path: join(artifacts, "graph-failure.png") });
    throw error;
  } finally {
    await browser.close();
  }
}

try {
  seed();
  await withProductionCli(baseline, homes[0], async baselineUrl => {
    await withCandidate(async candidateUrl => {
      const urls = [baselineUrl, candidateUrl];
      await contract(urls);
      report.git = await measure(urls, async url => {
        const reply = await (url === baselineUrl ? referenceHistory : history)(url, repo, 20);
        assert.equal(reply.status, 200);
        assert.equal(reply.body.commits.length, 20);
        return reply.body;
      });
      report.stream = await compareStream(baselineUrl);
      await compareGraph(urls);
      report.cancellation = await cancelGit(candidateUrl);
      assert.ok(report.git.T && report.stream.T, "p95 regression");
    });
  }, log);
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  report.errors.push(error.stack);
  throw error;
} finally {
  writeFileSync(join(artifacts, "report.json"), JSON.stringify(report, null, 2) + "\n");
  log.end();
  rmSync(fixture, { recursive: true, force: true });
}

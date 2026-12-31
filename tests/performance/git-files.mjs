// node tests/performance/git-files.mjs <installed baseline> <installed candidate> > git-files.json
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { cpus, loadavg, platform, release, tmpdir } from "node:os";
import { join } from "node:path";
import { testEnvironment, withProductionCli } from "../production-cli.mjs";

const [baseline, candidate] = process.argv.slice(2).map(dir => realpathSync(dir));
assert.ok(baseline && candidate && baseline !== candidate, "Expected two different production package directories");
const fixture = realpathSync(mkdtempSync(join(tmpdir(), "pi-git-files-")));
const repo = join(fixture, "project");
const cwd = join(fixture, "linked checkout");
const file = "报告 [1].txt";
const path = join(cwd, file);
const other = "报告 1.txt"; // A pathspec treating [1] as a glob would include this file.
const samples = 30;

function git(dir, ...args) {
  return execFileSync("git", args, { cwd: dir, env: testEnvironment(fixture), encoding: "utf8" });
}

function seed() {
  mkdirSync(repo);
  git(repo, "init", "-q", "-b", "main");
  for (let i = 0; i < 60; i++) {
    const dir = join(repo, "src-" + i);
    mkdirSync(dir);
    for (let j = 0; j < 100; j++) writeFileSync(join(dir, j + ".txt"), "tracked " + j + "\n");
  }
  writeFileSync(join(repo, file), "before\n");
  writeFileSync(join(repo, other), "neighbor\n");
  git(repo, "add", ".");
  git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Fixture");
  git(repo, "worktree", "add", "-q", "--detach", cwd);
  writeFileSync(path, "after\n");
  writeFileSync(join(cwd, other), "different neighbor\n");
  unlinkSync(join(cwd, "src-1", "0.txt"));
  writeFileSync(join(cwd, "new.txt"), "untracked\n");
  const count = git(cwd, "ls-files", "-z").split("\0").length - 1;
  assert.equal(count, 6002);
  return count;
}

async function authorize(base) {
  const response = await fetch(base + "/api/cwd/validate", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cwd }),
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).cwd, cwd);
}

function verify(kind, data) {
  if (kind === "diff") {
    assert.equal(data.supported, true);
    assert.equal(data.status, "modified");
    assert.match(data.patch, /\n-before\n\+after\n/);
    assert.doesNotMatch(data.patch, /neighbor/);
    return;
  }
  assert.equal(data.isGitRepository, true);
  assert.equal(data.repositoryRoot, cwd);
  assert.equal(data.files.length, 4);
  assert.deepEqual(Object.fromEntries(data.files.map(f => [f.filePath, f.status])), {
    [path]: "modified", [join(cwd, other)]: "modified",
    [join(cwd, "src-1", "0.txt")]: "deleted", [join(cwd, "new.txt")]: "untracked",
  });
  assert.equal(data.additions, 3);
  assert.equal(data.deletions, 3);
}

function distribution(times) {
  const sorted = times.toSorted((x, y) => x - y);
  const half = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
  return {
    count: sorted.length, min: sorted[0], median, p95: sorted[Math.ceil(0.95 * sorted.length) - 1],
    max: sorted.at(-1), samplesMs: times,
  };
}

async function compare(urls, kind) {
  const query = new URLSearchParams(kind === "status" ? { cwd } : { cwd, path });
  const requests = urls.map(base => base + "/api/git/" + kind + "?" + query);
  const times = [[], []];
  const failures = [];
  let reference;
  // First pair warms both servers. Each following pair alternates the same
  // operation on the same unchanged checkout. Include body read and JSON parse.
  for (let i = 0; i <= samples; i++) {
    for (const [side, url] of requests.entries()) {
      try {
        const start = performance.now();
        const response = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: "error" });
        const data = await response.json();
        const elapsed = performance.now() - start;
        assert.equal(response.status, 200);
        verify(kind, data);
        reference ??= data;
        assert.deepEqual(data, reference);
        if (i) times[side].push(elapsed);
      } catch (error) {
        failures.push({ version: side ? "candidate" : "base", round: i, error: error.message });
      }
    }
  }
  const [base, candidate] = times.map(distribution);
  const limitMs = Math.max(20, base.p95 * 0.1);
  const deltaMs = candidate.p95 - base.p95;
  return { base, candidate, failures, deltaMs, limitMs, T: !failures.length && deltaMs <= limitMs, response: reference };
}

try {
  const trackedFiles = seed();
  const homes = ["base", "candidate"].map(label => {
    const home = join(fixture, label);
    mkdirSync(join(home, "agent"), { recursive: true });
    return home;
  });
  const report = {
    trackedFiles, node: process.version, os: platform() + " " + release(), cpus: cpus().length,
    git: git(repo, "--version").trim(), load: loadavg(),
    builds: [baseline, candidate].map(dir => readFileSync(join(dir, ".next/BUILD_ID"), "utf8").trim()),
  };
  await withProductionCli(baseline, homes[0], a => withProductionCli(candidate, homes[1], async b => {
    await authorize(a);
    await authorize(b);
    report.status = await compare([a, b], "status");
    report.diff = await compare([a, b], "diff");
  }));
  report.loadAfter = loadavg();
  console.log(JSON.stringify(report, null, 2));
  if (!report.status.T || !report.diff.T) process.exitCode = 1;
} finally {
  rmSync(fixture, { recursive: true, force: true });
}

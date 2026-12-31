// macOS/Linux: node tests/performance/sessions.mjs <installed baseline> <installed candidate> [--large] [--smoke] > sessions.json
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { cpus, loadavg, platform, release, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs, promisify } from "node:util";
import { productionBuild, withProductionCli } from "../production-cli.mjs";

const { positionals, values: { large, smoke } } = parseArgs({
  allowPositionals: true, options: { large: { type: "boolean" }, smoke: { type: "boolean" } },
});
const [baseline, candidate] = positionals.map(dir => realpathSync(dir));
assert.ok(baseline && candidate && baseline !== candidate, "Expected two different production package directories");
const rounds = smoke ? 2 : 30;
const sessions = large ? 5000 : 256;
const messages = large ? 4 : 64;
// Keep 16 expected hits, below the search result limit at either catalog size.
const hitEvery = Math.ceil(sessions / 16);
const needle = "回滚记录";
const run = promisify(execFile);
const root = realpathSync(mkdtempSync(join(tmpdir(), "pi-sessions-")));

function seed(side) {
  const home = join(root, side);
  const cwd = join(home, "project");
  const dir = join(home, "snapshot");
  mkdirSync(join(home, "agent", "sessions"), { recursive: true });
  mkdirSync(cwd);
  mkdirSync(dir);
  const rows = [];
  const hits = [];
  let bytes = 0;
  for (let i = 0; i < sessions; i++) {
    const id = "session-" + i;
    const timestamp = step => new Date(Date.UTC(2026, 0, 1, 0, 0, i * 100 + step)).toISOString();
    const entries = [{ type: "session", version: 3, id, cwd, timestamp: timestamp(0) }];
    const first = "Review workspace " + i;
    for (let j = 1; j <= messages; j++) {
      const role = j % 2 ? "user" : "assistant";
      const text = j === 1 ? first : "Check the changes and run the tests. ".repeat(12);
      const content = [{ type: "text", text }];
      if (j === messages && i % hitEvery === 0) {
        content.push({ type: "text", text: needle + " " + i });
        hits.unshift([id, "m" + j, 1, needle]);
      }
      entries.push({ type: "message", id: "m" + j, parentId: j === 1 ? null : "m" + (j - 1),
        timestamp: timestamp(j), message: { role, content } });
    }
    const jsonl = entries.map(entry => JSON.stringify(entry)).join("\n") + "\n";
    writeFileSync(join(dir, id + ".jsonl"), jsonl);
    bytes += Buffer.byteLength(jsonl);
    rows.unshift([id, first, messages, timestamp(messages)]);
  }
  return { home, cwd, dir, rows, hits, bytes };
}

// One process table per sample captures both CLI trees, including short-lived Git children.
async function rssMiB(pids) {
  const { stdout } = await run("ps", ["-axo", "pid=,ppid=,rss="]);
  const rows = stdout.trim().split("\n").map(line => line.trim().split(/\s+/).map(Number));
  function sum(pid) {
    const row = rows.find(([id]) => id === pid);
    assert.ok(row, "Missing CLI process " + pid);
    return rows.filter(([, parent]) => parent === pid).reduce((total, [child]) => total + sum(child), row[2]);
  }
  return pids.map(pid => sum(pid) / 1024);
}

async function request(url) {
  const start = performance.now();
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
  const data = await response.json();
  const ms = performance.now() - start;
  assert.equal(response.status, 200);
  return { data, ms };
}

async function scan(server, round) {
  // A new absolute path cannot hit the scanner's in-memory or persisted index.
  // Keep the same JSONL bytes and timestamps, without flushing the OS page cache.
  const dir = join(server.home, "agent", "sessions", "snapshot-" + round);
  renameSync(server.dir, dir);
  server.dir = dir;
  const { data, ms } = await request(server.url + "/api/sessions?force=1");
  assert.deepEqual(data.sessions.map(s => {
    assert.equal(s.path, join(dir, s.id + ".jsonl"));
    assert.equal(s.cwd, server.cwd);
    return [s.id, s.firstMessage, s.messageCount, s.modified];
  }), server.rows);
  return ms;
}

async function search(server, round) {
  // The first search misses everywhere and reads every line into the text cache.
  const q = round === 0 ? "absent-phrase" : needle;
  const { data, ms } = await request(server.url + "/api/sessions/search?q=" + encodeURIComponent(q));
  assert.equal(data.truncated, false);
  assert.deepEqual(data.results.map(hit => [hit.session.id, hit.entryId, hit.blockIndex, hit.match]),
    round === 0 ? [] : server.hits);
  return ms;
}

function distribution(samplesMs) {
  const sorted = samplesMs.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return {
    count: sorted.length, min: sorted[0], max: sorted.at(-1),
    median: sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1], samplesMs,
  };
}

async function compare(servers, operation) {
  const times = [[], []];
  const failures = [];
  for (let round = 0; round <= rounds; round++) {
    for (const i of round % 2 ? [0, 1] : [1, 0]) {
      const server = servers[i];
      try {
        const ms = await operation(server, round);
        if (round) times[i].push(ms);
      } catch (error) {
        failures.push({ version: i ? "candidate" : "base", round, error: error.message });
      }
    }
  }
  const [base, candidate] = times.map(distribution);
  const deltaMs = candidate.p95 - base.p95;
  const limitMs = Math.max(20, base.p95 * 0.1);
  return { base, candidate, failures, deltaMs, limitMs, T: !failures.length && deltaMs <= limitMs };
}

async function measure(servers) {
  const pids = servers.map(server => server.pid);
  const start = performance.now();
  const readings = [];
  let done = false;
  async function sample() {
    // Include the final retained heap before either CLI is stopped.
    while (true) {
      const values = await rssMiB(pids);
      readings.push([Math.round(performance.now() - start), ...values]);
      if (done) return;
      await delay(40);
    }
  }
  async function requests() {
    const coldScan = await compare(servers, scan);
    const hotSearch = await compare(servers, search);
    return { coldScan, hotSearch };
  }
  const [timings] = await Promise.all([requests().finally(() => { done = true; }), sample()]);
  const [base, candidate] = pids.map((_, i) => Math.max(...readings.map(row => row[i + 1])));
  const delta = candidate - base;
  const limit = Math.max(32, base * 0.15);
  return { ...timings, peakMiB: { base, candidate, delta, limit, M: delta <= limit, readings } };
}

try {
  const a = seed("a");
  const b = seed("b");
  assert.equal(a.bytes, b.bytes);
  const report = {
    node: process.version, os: platform() + " " + release(), cpus: cpus().length, load: loadavg(),
    builds: [baseline, candidate].map(dir => productionBuild(dir)),
    smoke: !!smoke, rounds, sessions, messagesPerSession: messages, hits: a.hits.length, bytes: a.bytes,
  };
  const result = await withProductionCli(baseline, a.home, (url, pid) =>
    withProductionCli(candidate, b.home, (otherUrl, otherPid) =>
      measure([{ ...a, url, pid }, { ...b, url: otherUrl, pid: otherPid }])));
  console.log(JSON.stringify({ ...report, ...result, loadAfter: loadavg() }, null, 2));
  if (result.coldScan.failures.length || result.hotSearch.failures.length ||
      (!smoke && (!result.coldScan.T || !result.hotSearch.T || !result.peakMiB.M))) process.exitCode = 1;
} finally {
  rmSync(root, { recursive: true, force: true });
}

// macOS/Linux: node tests/performance/session-terminal.mjs <installed CLI> <service dir> [--smoke] > results.json
import { productionBuild } from "../production-cli.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { cpus, loadavg, platform, release } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { events, nextEvent, withPair } from "../contracts/p4-4-client.mjs";

const [baseline, candidate, mode] = process.argv.slice(2);
const smoke = mode === "--smoke";
const rounds = smoke ? 2 : 30;
const messages = 5000;
const chunkBytes = 16384;
const chunks = smoke ? 32 : 512;
const intervalMs = 10;
const run = promisify(execFile);
const report = {
  platform: [platform(), release(), process.arch, cpus()[0].model], load: loadavg(), node: process.version,
  command: process.argv, baselineBuild: productionBuild(baseline),
  smoke, rounds, messages, pressure: { chunkBytes, chunks, intervalMs }, failures: [],
};
const history = Array.from({ length: messages }, (_, index) => {
  const text = "Entry " + (index + 1) + " · " + "Read a file. ".repeat(8);
  return JSON.stringify({
    type: "message", id: "m" + (index + 1), parentId: index === 0 ? null : "m" + index,
    timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, index + 1)).toISOString(),
    message: { role: index % 2 ? "assistant" : "user", content: [{ type: "text", text }] },
  });
}).join("\n") + "\n";

function seed(server, round) {
  // New file and session key each round. Keep OS caches and server warm, but
  // force an uncached sidebar scan and manager open before paging up once.
  const dir = join(server.home, "agent", "sessions", "sample");
  mkdirSync(dir, { recursive: true });
  const id = "session-" + round;
  const path = join(dir, id + ".jsonl");
  if (round) unlinkSync(join(dir, "session-" + (round - 1) + ".jsonl"));
  const header = { type: "session", id, cwd: server.cwd, version: 3, timestamp: "2026-01-01T00:00:00Z" };
  writeFileSync(path, JSON.stringify(header) + "\n" + history);
  return { id, path };
}

function samples() {
  return [[], []];
}

function result(times) {
  const [base, candidate] = times.map(samplesMs => {
    const ordered = samplesMs.toSorted((a, b) => a - b);
    return { count: samplesMs.length, p95: ordered[Math.ceil(ordered.length * 0.95) - 1], samplesMs };
  });
  const deltaMs = candidate.p95 - base.p95;
  const limitMs = Math.max(20, base.p95 * 0.1);
  const T = smoke ? null : Math.min(base.count, candidate.count) >= 30 && deltaMs <= limitMs;
  return { base, candidate, deltaMs, limitMs, T };
}

async function alternate(servers, work) {
  for (let round = 0; round <= rounds; round++) {
    for (const [index, server] of servers.entries()) {
      try {
        await work(server, round, (times, ms) => {
          if (round !== 0) times[index].push(ms);
        });
      } catch (error) {
        report.failures.push({ round, index, message: error.message.slice(0, 500) });
        throw error;
      }
    }
  }
}

function validate(context, start) {
  assert.equal(context.hasMore, true);
  assert.equal(context.oldestEntryId, "m" + start);
  assert.deepEqual(context.entryIds, Array.from({ length: 50 }, (_, i) => "m" + (start + i)));
  assert.equal(context.messages.length, 50);
}

async function sessions(servers) {
  const summary = samples(), open = samples(), page = samples();
  await alternate(servers, async (server, round, record) => {
    const { id, path } = seed(server, round);
    const session = "/api/sessions/" + id;
    const start = performance.now();
    const catalog = await server.json("/api/sessions?summary=1&force=1");
    const summaryMs = performance.now() - start;
    assert.deepEqual(catalog.sessions.map(row => [row.id, row.path]), [[id, path]]);
    record(summary, summaryMs);
    const opening = performance.now();
    const detail = await server.json(session + "?deferThinking=1&deferMedia=1&deferUploads=1&tree=summary");
    const openMs = performance.now() - opening;
    assert.equal(detail.sessionId, id);
    assert.equal(detail.leafId, "m5000");
    validate(detail.context, 4951);
    record(open, openMs);
    const paging = performance.now();
    const more = await server.json(session + "/context?deferThinking=1&deferMedia=1&deferUploads=1&before=" + detail.context.oldestEntryId);
    const pageMs = performance.now() - paging;
    validate(more.context, 4901);
    record(page, pageMs);
  });
  return { summary: result(summary), open: result(open), page: result(page) };
}

// Both PTYs run this same small foreground process. Disable the terminal's
// own line echo, so an ACK requires the child to actually receive the input.
const echo = [
  'const lines = require("node:readline").createInterface({ input: process.stdin });',
  'console.log("READY-" + process.pid);',
  'lines.on("line", line => {',
  '  if (line !== "load") return console.log("ACK-" + line);',
  '  let remaining = ' + chunks + ';',
  '  const body = "x".repeat(' + chunkBytes + ');',
  '  const tick = setInterval(() => {',
  '    process.stdout.write(body);',
  '    if (--remaining === 0) { clearInterval(tick); console.log("END"); }',
  '  }, ' + intervalMs + ');',
  '});',
].join("\n");

async function foreground(server) {
  seed(server, 0);
  await server.json("/api/sessions?force=1");
  writeFileSync(join(server.home, "echo.cjs"), echo);
  const shell = await server.shell();
  const stream = events(server.base + "/api/terminal/events?t=" + shell.id);
  let offset = 0;
  async function receive(pattern) {
    const parts = [];
    let suffix = "";
    await nextEvent(stream, event => {
      assert.equal(event.id, shell.id);
      assert.equal(event.type, "output");
      assert.equal(event.offset, offset + event.data.length);
      offset = event.offset;
      parts.push(event.data);
      // Scanning the full transcript on each event stalls the reader quadratically.
      suffix = (suffix + event.data).slice(-128);
      return pattern.test(suffix);
    });
    return parts.join("");
  }
  await shell.input('stty -echo; exec "' + process.execPath + '" "$HOME/echo.cjs"\r');
  await receive(/READY-\d+\r?\n/);
  return { shell, receive, stream };
}

async function rss(pids) {
  const { stdout } = await run("ps", ["-axo", "pid=,ppid=,rss="]);
  const rows = stdout.trim().split("\n").map(line => line.trim().split(/\s+/).map(Number));
  function sum(pid) {
    const row = rows.find(([id]) => id === pid);
    assert.ok(row, "Process exited " + pid);
    return rows.filter(([, parent]) => parent === pid).reduce((total, [id]) => total + sum(id), row[2]);
  }
  return pids.map(pid => sum(pid) / 1024);
}

async function pressure(servers, terminals) {
  const readings = [];
  const pids = servers.map(server => server.pid);
  const start = performance.now();
  let done = false;
  async function sample() {
    while (true) {
      readings.push([Math.round(performance.now() - start), ...await rss(pids)]);
      if (done) return;
      await delay(40);
    }
  }
  async function load({ shell, receive }) {
    const read = receive(/END\r?\n$/);
    await shell.input("load\r");
    const data = await read;
    assert.equal(data.length, chunks * chunkBytes + 5);
    assert.ok(data.startsWith("x".repeat(chunks * chunkBytes)));
  }
  await Promise.all([sample(), Promise.all(terminals.map(load)).finally(() => { done = true; })]);
  const [base, candidate] = pids.map((_, i) => Math.max(...readings.map(row => row[i + 1])));
  const limitMiB = Math.max(32, base * 0.15);
  const deltaMiB = candidate - base;
  return { base, candidate, limitMiB, deltaMiB, M: smoke ? null : deltaMiB <= limitMiB, readings };
}

async function terminal(servers) {
  const terminals = [];
  const echo = samples();
  try {
    for (const server of servers) terminals.push(await foreground(server));
    await alternate(terminals, async ({ shell, receive }, round, record) => {
      const ack = "ACK-" + round + "\r\n";
      const start = performance.now();
      const read = receive(new RegExp(ack));
      const sent = shell.input(round + "\r");
      const response = await read;
      const ms = performance.now() - start;
      await sent;
      assert.equal(response, ack);
      record(echo, ms);
    });
    return { echo: result(echo), peakRSSMiB: await pressure(servers, terminals) };
  } finally {
    for (const { stream, shell } of terminals) {
      await stream.return();
      await shell.close();
    }
  }
}

try {
  await withPair(baseline, candidate, async servers => {
    Object.assign(report, await terminal(servers));
    Object.assign(report, await sessions(servers));
  });
  if (!smoke) {
    for (const metric of ["summary", "open", "page", "echo"]) assert.ok(report[metric].T, metric);
    assert.ok(report.peakRSSMiB.M, "peak RSS");
  }
} finally {
  console.log(JSON.stringify(report, null, 2));
}

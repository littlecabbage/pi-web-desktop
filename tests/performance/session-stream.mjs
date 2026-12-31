// Run on macOS/Linux against two disposable, installed production package directories:
// node tests/performance/session-stream.mjs <baseline> <candidate> > session-stream.json
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { cpus, loadavg, platform, release, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const run = promisify(execFile);
const id = "session-load";
const path = "/api/agent/" + id;
const samples = 30;
const seconds = Number(process.argv[4] ?? 60);
assert.ok(Number.isSafeInteger(seconds) && seconds >= 1);
const intervalMs = 50;
const count = seconds * 1000 / intervalMs;
const payloadBytes = 50 * 1024;
const slowBytesPerSecond = 800 * 1024;

// A real extension command, with no provider or network calls. Notify events
// aren't replaceable deltas, so both subscribers must see every sequence number.
const extension = `export default function (pi) {
  pi.registerCommand("session-load", {
    handler: async (_args, ctx) => {
      const body = "x".repeat(${payloadBytes});
      const start = performance.now();
      for (let i = 0; i < ${count}; i++) {
        await new Promise(done => setTimeout(done, Math.max(0, start + i * ${intervalMs} - performance.now())));
        ctx.ui.notify("load:" + i + ":" + body);
      }
      await new Promise(done => setTimeout(done, Math.max(0, start + ${seconds * 1000} - performance.now())));
      ctx.ui.notify("load:end");
    },
  });
}`;

async function json(url, body) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(body ? seconds * 1000 + 15000 : 10000),
    ...(body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  assert.equal(response.status, 200, url);
  return response.json();
}

async function withServer(directory, work) {
  const root = resolve(directory);
  const buildId = readFileSync(join(root, ".next/BUILD_ID"), "utf8").trim();
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise(done => probe.close(done));
  const url = "http://127.0.0.1:" + port;
  const home = realpathSync(mkdtempSync(join(tmpdir(), "session-stream-")));
  const cwd = join(home, "project");
  const agent = join(home, "agent");
  const sessions = join(agent, "sessions", "load");
  mkdirSync(cwd);
  mkdirSync(sessions, { recursive: true });
  mkdirSync(join(agent, "extensions"));
  writeFileSync(join(agent, "extensions", "load.js"), extension);
  writeFileSync(join(agent, "models.json"), JSON.stringify({ providers: {
    fixture: { baseUrl: "http://127.0.0.1:9/v1", api: "openai-completions", apiKey: "fake", models: [{ id: "demo", name: "Demo" }] },
  } }));
  const timestamp = "2026-08-23T00:00:00.000Z";
  writeFileSync(join(sessions, "2026-08-23T00-00-00-000Z_" + id + ".jsonl"), [
    { type: "session", version: 3, id, timestamp, cwd },
    { type: "message", id: "one", parentId: null, timestamp, message: { role: "user", content: "Session load" } },
  ].map(entry => JSON.stringify(entry)).join("\n") + "\n");
  const server = spawn(process.execPath, [join(root, "bin/pi-web.js"), "--no-open", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: root,
    env: {
      PATH: process.env.PATH, HOME: home, TMPDIR: home, PI_CODING_AGENT_DIR: agent,
      PI_WEB_DESKTOP_SKIP_VERSION_CHECK: "1", NEXT_TELEMETRY_DISABLED: "1",
    },
    stdio: ["ignore", process.stderr, process.stderr],
  });
  const exited = once(server, "close");
  try {
    for (let attempt = 0; attempt < 300; attempt++) {
      assert.equal(server.exitCode, null, "CLI exited before startup");
      const catalog = await json(url + "/api/sessions").catch(error => {
        if (error.cause?.code !== "ECONNREFUSED") throw error;
      });
      if (catalog) {
        assert.deepEqual(catalog.sessions.map(s => [s.id, s.cwd]), [[id, cwd]]);
        return await work({ url, pid: server.pid, buildId });
      }
      await delay(100);
    }
    throw Error("CLI readiness timeout");
  } finally {
    server.kill("SIGTERM");
    const force = setTimeout(() => server.kill("SIGKILL"), 12000);
    const [, signal] = await exited;
    clearTimeout(force);
    rmSync(home, { recursive: true, force: true });
    assert.notEqual(signal, "SIGKILL", "CLI did not shut down gracefully");
    assert.equal(await fetch(url + "/api/sessions").catch(() => null), null, "Server still listening");
  }
}

async function* events(url, holder, signal) {
  const response = await fetch(url + path + "/events?holder=" + holder, { signal, redirect: "error" });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^text\/event-stream/);
  let buffer = "";
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    const frames = (buffer + chunk).split("\n\n");
    buffer = frames.pop();
    for (const frame of frames) {
      if (frame.startsWith("data: ")) yield JSON.parse(frame.slice(6));
    }
  }
  throw Error("SSE ended prematurely");
}

async function connect(url, holder, signal) {
  const start = performance.now();
  const stream = events(url, holder, signal);
  const { value } = await stream.next();
  const ms = performance.now() - start;
  assert.deepEqual(value, { type: "connected", sessionId: id, isStreaming: false, pendingExtensionUiIds: [] });
  return { stream, ms };
}

async function rssMiB(pid) {
  const { stdout } = await run("ps", ["-axo", "pid=,ppid=,rss="]);
  const rows = stdout.trim().split("\n").map(line => line.trim().split(/\s+/).map(Number));
  function sum(id) {
    const self = rows.find(([child]) => child === id);
    assert.ok(self, "Server process exited");
    return rows.filter(([, parent]) => parent === id).reduce((total, [child]) => total + sum(child), self[2]);
  }
  return sum(pid) / 1024;
}

async function consume(stream, slow) {
  let received = 0;
  let started;
  let heartbeats = 0;
  const otherEvents = [];
  for await (const event of stream) {
    assert.ok(!["prompt_error", "extension_error", "startup_error"].includes(event.type), event.type);
    if (event.type === "heartbeat") {
      heartbeats++;
      continue;
    }
    if (event.method !== "notify" || !event.message.startsWith("load:")) {
      otherEvents.push(event.type);
      continue;
    }
    if (event.message === "load:end") {
      assert.equal(received, count);
      return { received, heartbeats, otherEvents, elapsedMs: performance.now() - started };
    }
    started ??= performance.now();
    const prefix = "load:" + received + ":";
    assert.ok(event.message.startsWith(prefix), "Missing, repeated or reordered event " + received);
    assert.equal(event.message.length, prefix.length + payloadBytes);
    received++;
    if (slow && performance.now() - started < seconds * 1000) {
      await delay(Math.max(0, started + received * payloadBytes / slowBytesPerSecond * 1000 - performance.now()));
    }
  }
}

async function exercise({ url, pid }) {
  const stop = AbortSignal.timeout(seconds * 1000 + 30000);
  const debug = async () => (await json(url + "/api/agent/debug?session=" + id)).session;
  const fast = await connect(url, "fast", stop);
  const slow = await connect(url, "slow", stop);
  // Columns: elapsed ms, CLI process tree RSS (MiB), slow queue bytes, dropped events.
  const readings = [];
  const idleMiB = await rssMiB(pid);
  const start = performance.now();
  let done = false;
  const sampling = (async () => {
    while (!done) {
      const rss = await rssMiB(pid);
      const { eventStreams } = await debug();
      const backlog = eventStreams.find(e => e.holder === "slow");
      if (backlog) readings.push([Math.round(performance.now() - start), rss, backlog.queuedBytes, backlog.droppedEvents]);
      await delay(200);
    }
  })();
  const delivery = Promise.all([
    consume(fast.stream, false), consume(slow.stream, true),
    json(url + path, { type: "prompt", message: "/session-load" }),
  ]).finally(() => { done = true; });
  const [[normal, delayed, command]] = await Promise.all([delivery, sampling]);
  assert.ok(command.success);
  let session = await debug();
  for (let i = 0; session.eventStreams.length && i < 50; i++) {
    await delay(50);
    session = await debug();
  }
  assert.equal(session.eventStreams.length, 0);
  assert.equal(session.lifecycle.starts, 1);
  assert.ok(Math.abs(normal.elapsedMs - seconds * 1000) < 1500);
  assert.ok(readings.length >= seconds);
  // A heartbeat can be suppressed above the stream high-water mark. Count
  // those separately from the numbered extension output and all other events.
  assert.deepEqual(delayed.otherEvents, normal.otherEvents);
  const suppressed = normal.heartbeats - delayed.heartbeats;
  assert.ok(readings.every(row => row[3] <= suppressed), "Unexpected non-heartbeat drops");
  const peakMiB = Math.max(...readings.map(row => row[1]));
  const backlogBytes = Math.max(...readings.map(row => row[2]));
  if (seconds >= 60) assert.ok(backlogBytes > 0, "Slow reader did not create a server-side backlog");
  return { normal, delayed, idleMiB, peakMiB, backlogBytes, starts: session.lifecycle.starts, remainingStreams: session.eventStreams.length, readings };
}

const [base, candidate] = process.argv.slice(2, 4);
assert.notEqual(realpathSync(base), realpathSync(candidate));
const report = { node: process.version, os: platform() + " " + release(), cpus: cpus().length, load: loadavg(),
  seconds, intervalMs, payloadBytes, slowBytesPerSecond, samples };
await withServer(base, a => withServer(candidate, async b => {
  const timings = [[], []];
  for (let i = 0; i <= samples; i++) {
    for (const [index, { url }] of [a, b].entries()) {
      const { stream, ms } = await connect(url, "timing", AbortSignal.timeout(30000));
      if (i) timings[index].push(ms); // First connection starts the SDK and binds extensions.
      await stream.return();
    }
  }
  // Run both loads together so neither server has a full minute of idle GC before its measurement.
  const loads = await Promise.all([exercise(a), exercise(b)]);
  for (const [index, server] of [a, b].entries()) {
    const connectedMs = timings[index];
    const ordered = connectedMs.toSorted((x, y) => x - y);
    const p95 = ordered[Math.ceil(samples * 0.95) - 1];
    report[index ? "candidate" : "base"] = { buildId: server.buildId, connectedMs, p95, ...loads[index] };
  }
}));
const { base: before, candidate: after } = report;
report.loadAfter = loadavg();
report.T = after.p95 - before.p95 <= Math.max(20, before.p95 * 0.1);
report.M = after.peakMiB - before.peakMiB <= Math.max(32, before.peakMiB * 0.15);
report.failedSnapshots = samples * 2 - before.connectedMs.length - after.connectedMs.length;
console.log(JSON.stringify(report, null, 2));
if (!report.T || !report.M || report.failedSnapshots) process.exitCode = 1;

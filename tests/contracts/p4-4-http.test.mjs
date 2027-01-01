import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { createApp } = await jiti.import("../../apps/server/src/create-app.ts");
const { sessionRoutes } = await jiti.import("../../apps/server/src/routes/sessions/index.ts");
const { terminalRoutes } = await jiti.import("../../apps/server/src/routes/terminal/index.ts");
const { getTerminalStats, killTerminal, openTerminal } = await jiti.import("../../core/src/terminal/manager.ts");
const { listPageStreams } = await jiti.import("../../apps/server/src/http/page-stream-registry.ts");

const host = "127.0.0.1:30141";
function request(path, options) {
  return new Request("http://" + host + path, { headers: { host }, ...options });
}

test("auto-name dispatch is optional, decodes the session once, and obeys the shared origin check", async () => {
  const path = "/api/sessions/test%20session/auto-name";
  const plain = createApp(sessionRoutes());
  assert.equal((await plain(request(path, { method: "POST" }))).status, 404);
  let calls = 0;
  const app = createApp(sessionRoutes(async (req, context) => {
    calls++;
    return Response.json({ id: (await context.params).id, body: await req.text() });
  }));
  assert.equal((await app(request(path))).status, 405);
  assert.equal((await app(request(path, { method: "POST", headers: { host, origin: "https://foreign.example" } }))).status, 403);
  const reply = await app(request(path, { method: "POST", body: "fixture" }));
  assert.deepEqual(await reply.json(), { id: "test session", body: "fixture" });
  assert.equal(calls, 1);
});

function terminal(t, id) {
  let emit;
  openTerminal(() => ({
    pid: 1,
    onData(send) { emit = send; },
    onExit() {},
    kill() {},
  }), "/tmp", 80, 24, id);
  t.after(() => killTerminal(id, true));
  return emit;
}

test("a stalled terminal subscriber drops only its own listener, and the next stream resumes at a UTF-16 cursor", async t => {
  const app = createApp(terminalRoutes);
  const emit = terminal(t, "one");
  const open = offset => app(request("/api/terminal/events?t=one:" + offset));
  const slow = await open(0);
  const fast = await open(0);
  const reader = fast.body.getReader();
  t.after(() => reader.cancel());
  await reader.read();
  await reader.read();
  const block = "中文😎".repeat(2048);
  for (let i = 1; i <= 50; i++) {
    emit(block);
    const data = JSON.parse(new TextDecoder().decode((await reader.read()).value).slice(6));
    assert.equal(data.offset, block.length * i);
    assert.equal(data.data, block);
  }
  assert.equal(getTerminalStats().listeners, 1);
  assert.equal(listPageStreams().length, 1);
  assert.ok((await slow.arrayBuffer()).byteLength < 600 * 1024);
  await reader.cancel();
  const resumed = await open(49 * block.length);
  const cursor = resumed.body.getReader();
  await cursor.read();
  const reply = JSON.parse(new TextDecoder().decode((await cursor.read()).value).slice(6));
  assert.equal(reply.data, block);
  assert.equal(reply.reset, false);
  await cursor.cancel();
  assert.equal(getTerminalStats().listeners, 0);
  assert.equal(listPageStreams().length, 0);
});

test("oversized escaped replay cannot leave later terminals subscribed to a closed stream", async t => {
  const app = createApp(terminalRoutes);
  const query = new URLSearchParams();
  for (let i = 0; i < 7; i++) {
    const id = "replay-" + i;
    terminal(t, id)("\u0000".repeat(128 * 1024));
    query.append("t", id);
  }
  const response = await app(request("/api/terminal/events?" + query));
  await response.body.cancel();
  assert.equal(listPageStreams().length, 0);
  assert.equal(getTerminalStats().listeners, 0);
});

import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { POST } = await jiti.import("./[id]/route.ts");
const { GET } = await jiti.import("./[id]/events/route.ts");
const { sendAgentCommand, isPromptRejectedError } = await jiti.import("../../../apps/web/src/client/agent-client.ts");
const id = "active-fixture";
const params = Promise.resolve({ id });

function register(t, session) {
  const previous = globalThis.__piSessions;
  t.after(() => { globalThis.__piSessions = previous; });
  globalThis.__piSessions = new Map([[id, { isAlive: () => true, evictIfDiskAhead: () => false, ...session }]]);
}

test("losing a response after prompt admission is not permission to retry", async (t) => {
  const submitted = [];
  register(t, {
    async send(command) {
      submitted.push(command);
      return null;
    },
  });
  t.mock.method(globalThis, "fetch", async (path, options) => {
    const response = await POST(new Request(new URL(path, "http://localhost"), options), { params });
    assert.deepEqual(await response.json(), { success: true, data: null });
    throw new TypeError("connection lost after admission");
  });
  const prompt = { type: "prompt", message: "once" };
  await assert.rejects(sendAgentCommand(id, prompt), error => {
    assert.match(error.message, /connection lost after admission/);
    assert.equal(isPromptRejectedError(error), false);
    return true;
  });
  assert.deepEqual(submitted, [prompt]);
});

test("a stalled stream loses only its listener while another receives ordered events", { timeout: 5000 }, async (t) => {
  const listeners = new Set();
  const key = "PI_WEB_DESKTOP_SSE_BACKLOG_LIMIT_BYTES";
  const previous = process.env[key];
  process.env[key] = String(64 * 1024);
  t.after(() => {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  });
  register(t, {
    isStreaming: true,
    onEvent(listener) {
      listeners.add(listener);
      listener({ type: "extension_ui_request", method: "confirm", id: "choice", title: "Proceed?" });
      return () => listeners.delete(listener);
    },
    send: () => assert.fail("disconnect sent a command"),
    shutdown: () => assert.fail("disconnect shut down a shared session"),
  });
  async function read(reader) {
    const { value } = await reader.read();
    return JSON.parse(new TextDecoder().decode(value).slice("data: ".length));
  }
  async function connect() {
    const response = await GET(new Request(`http://localhost/api/agent/${id}/events`), { params });
    const reader = response.body.getReader();
    t.after(() => reader.cancel().catch(() => {}));
    assert.equal(new TextDecoder().decode((await reader.read()).value), ":\n\n");
    assert.deepEqual(await read(reader), {
      type: "connected", sessionId: id, isStreaming: true, pendingExtensionUiIds: ["choice"],
    });
    assert.equal((await read(reader)).id, "choice");
    return reader;
  }
  const slow = await connect();
  const fast = await connect();
  assert.equal(listeners.size, 2);
  const failed = assert.rejects(slow.closed, /client backlog exceeded/);
  for (let sequence = 0; sequence < 3; sequence++) {
    const event = { type: "extension_ui_request", id: String(sequence), method: "notify", message: "x".repeat(70000) };
    for (const emit of listeners) emit(event);
    assert.equal((await read(fast)).id, event.id);
  }
  await failed;
  assert.equal(listeners.size, 1);
  await fast.cancel();
  assert.equal(listeners.size, 0);
  const replacement = await connect();
  for (const emit of listeners) emit({ type: "session_ended", sessionId: id });
  assert.deepEqual(await read(replacement), { type: "session_ended", sessionId: id });
  assert.equal((await replacement.read()).done, true);
  assert.equal(listeners.size, 0);
});

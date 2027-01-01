import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { activeStreamClosers } from "@pi-web-desktop/core/events/agent-streams";
import { hasTerminal, openTerminal } from "@pi-web-desktop/core/terminal/manager";
import { createSessionRegistry } from "@pi-web-desktop/pi-runtime/sessions/registry";
import { startServerServices } from "./server-services.ts";

test("two HTTP entry points share startup and drain SSE, terminals and sessions once without Next", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "platform-services-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  process.env.PI_CODING_AGENT_DIR = dir;
  const other = await import("./server-services.ts?second-host");
  const before = process.listenerCount("SIGTERM");
  const errors = process.stdout.listenerCount("error");
  const close = startServerServices();
  const secondClose = other.startServerServices();
  assert.equal(close, secondClose);
  assert.equal(process.stdout.listenerCount("error"), errors + 1);
  const calls = [];
  activeStreamClosers.add((action) => calls.push(["stream", action]));
  const id = openTerminal(() => ({
    onData() {}, onExit() {}, kill() { calls.push(["pty"]); },
  }), dir, 80, 24);
  const registry = createSessionRegistry(globalThis, 1000);
  registry.register({
    sessionId: "test",
    isChatOnly: () => true, onDestroy() {}, start() {},
    async shutdown() { calls.push(["session"]); },
    destroy() { calls.push(["destroy"]); },
  });
  assert.equal(process.listenerCount("SIGTERM"), before + 1);
  await Promise.all([close(), secondClose()]);
  assert.equal(process.listenerCount("SIGTERM"), before);
  assert.equal(hasTerminal(id), false);
  assert.throws(() => openTerminal(() => assert.fail("spawned after shutdown"), dir, 80, 24), /shutting down/);
  assert.deepEqual(calls, [["stream", "error"], ["pty"], ["session"]]);
});

test("a stream arriving after shutdown closes even if the SDK is still starting", async () => {
  const { createJiti } = await import("jiti");
  const { createAgentEventStream, countAgentEventStreams } = await createJiti(import.meta.url).import("./agent/agent-event-stream.ts");
  await startServerServices()();
  const before = countAgentEventStreams();
  const stream = createAgentEventStream(new Request("http://localhost/"), "late", new Promise(() => {}));
  await assert.rejects(stream.getReader().read(), /shutting down/);
  assert.equal(countAgentEventStreams(), before);
});

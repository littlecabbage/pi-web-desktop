import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createSessionRegistry } from "../src/sessions/registry.ts";

test("a second route can answer a registered session while the original start still waits", async () => {
  const host = { process: new EventEmitter() };
  const first = createSessionRegistry(host, 5000);
  const next = createSessionRegistry(host, 5000);
  assert.equal(next.peek(), undefined);
  assert.equal(host.process.listenerCount("exit"), 0);
  const dialog = Promise.withResolvers();
  const wrapper = {
    sessionId: "answer",
    onDestroy() {},
    start() {},
    isChatOnly: () => false,
    isAlive: () => true,
    beginExtensionBinding() {},
    answer: dialog.resolve,
  };
  const pending = first.start("answer", async () => {
    first.register(wrapper);
    await dialog.promise;
    return wrapper;
  });
  const { session } = await next.start("answer", () => assert.fail("duplicated the wrapper"));
  assert.equal(next.pendingStart("answer"), pending);
  session.answer();
  assert.equal((await pending).session, session);
  assert.equal(next.pendingStart("answer"), undefined);
  assert.equal(host.process.listenerCount("exit"), 1);
});

test("a failed start releases only its own lock and project reference across reloads", async () => {
  const host = { process: new EventEmitter() };
  const registry = createSessionRegistry(host, 5000);
  const reload = createSessionRegistry(host, 5000);
  const failed = Promise.withResolvers();
  const second = Promise.withResolvers();
  let reentrant;
  const start = registry.start("a", async (track) => {
    track("/project");
    reentrant = reload.start("a", () => assert.fail("re-entered the session factory"));
    return failed.promise;
  });
  const other = reload.start("b", async (track) => {
    track("/project");
    return second.promise;
  });
  assert.equal(reentrant, start);
  failed.reject(new Error("SDK refused startup"));
  await assert.rejects(start, /SDK refused startup/);
  assert.deepEqual(reload.startingIds(), ["b"]);
  assert.ok(registry.isStartingIn("/project"));
  second.resolve({ sessionId: "b" });
  await other;
  assert.equal(reload.isStartingIn("/project"), false);
  assert.deepEqual(registry.startingIds(), []);
});

test("parallel starts build one real SDK wrapper and process exit synchronously requests its destruction", (t) => {
  const home = mkdtempSync(join(tmpdir(), "pi-session-process-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const output = execFileSync(process.execPath, ["--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { writeSync } from "node:fs";
    import { createJiti } from "jiti";
    const { startRpcSession, getRpcSessionLifecycle } = await createJiti(import.meta.url).import("./apps/server/src/services/agent/rpc-manager.ts");
    const starts = await Promise.all(Array.from({ length: 8 }, () =>
      startRpcSession("__new__shared", "", process.env.HOME, { toolNames: [] })
    ));
    const { realSessionId, session } = starts[0];
    assert.ok(starts.every(start => start.session === session));
    assert.equal(getRpcSessionLifecycle(realSessionId).starts, 1);
    session.onEvent(event => {
      if (event.type === "session_shutdown") writeSync(1, "shutdown\\n");
    });
    process.exit(0);
  `], {
    cwd: new URL("../../../", import.meta.url),
    env: { ...process.env, HOME: home, USERPROFILE: home, PI_CODING_AGENT_DIR: join(home, "agent") },
    encoding: "utf8",
    timeout: 30_000,
  });
  assert.deepEqual(output.split("\n").filter(line => line === "shutdown"), ["shutdown"]);
});

test("shutdown destroys a late SDK session before it can bind extensions or enter the live registry", async () => {
  const host = { process: new EventEmitter() };
  const registry = createSessionRegistry(host, 1000);
  const barrier = Promise.withResolvers();
  let destroyed = 0;
  const pending = registry.start("late", async () => {
    await barrier.promise;
    const session = {
      sessionId: "late",
      destroy() { destroyed++; },
      start() { assert.fail("started after shutdown"); },
    };
    registry.register(session);
    return session;
  });
  host.process.emit("SIGTERM");
  barrier.resolve();
  await assert.rejects(pending, /shutting down/);
  await assert.rejects(registry.start("other", () => assert.fail("created after shutdown")), /shutting down/);
  assert.equal(destroyed, 1);
  assert.equal(registry.all().size, 0);
  assert.deepEqual(registry.startingIds(), []);
});

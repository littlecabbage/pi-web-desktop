import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { serviceLifecycle } from "../src/events/service-lifecycle.ts";

test("route copies share one warmup, one listener set and one in-flight shutdown", async () => {
  const host = new EventEmitter();
  const first = serviceLifecycle(host);
  const copy = await import("../src/events/service-lifecycle.ts?copy");
  const second = copy.serviceLifecycle(host);
  const calls = [];
  first.start(() => calls.push("warm"));
  second.start(() => assert.fail("second warmup"));
  const pending = Promise.withResolvers();
  first.onShutdown(() => {
    calls.push("session");
    return pending.promise;
  }, () => calls.push("destroy"));
  second.onShutdown(() => { calls.push("pty"); }, () => calls.push("kill"));
  for (const event of ["SIGINT", "SIGTERM", "exit"]) assert.equal(host.listenerCount(event), 1);
  host.emit("SIGTERM");
  host.emit("SIGINT");
  const close = second.close();
  assert.equal(close, first.close());
  assert.deepEqual(calls, ["warm", "session", "pty"]);
  pending.resolve();
  await close;
  assert.deepEqual(host.eventNames(), []);
  host.emit("exit");
  assert.deepEqual(calls, ["warm", "session", "pty"]);
});

test("a synchronous process exit still destroys pending sessions without closing a PTY twice", () => {
  const host = new EventEmitter();
  const lifecycle = serviceLifecycle(host);
  const calls = [];
  lifecycle.onShutdown(() => new Promise(() => {}), () => calls.push("destroy"));
  lifecycle.onShutdown(() => { calls.push("close"); }, () => calls.push("kill"));
  host.emit("SIGINT");
  host.emit("exit");
  assert.deepEqual(calls, ["close", "destroy"]);
});

import assert from "node:assert/strict";
import test from "node:test";
import { createComponentHost } from "../src/component-host/host.ts";

const target = { id: "echo", protocol: 1 };
const entry = { ...target, capabilities: ["panel", "call"], load: async () => ({ call: input => input }) };
const request = { ...target, capability: "call", input: "hello" };
const signal = new AbortController().signal;

test("empty component hosts deny calls and toggles without executing any code", async () => {
  const host = createComponentHost([], { signal });
  assert.deepEqual(host.list(), { components: [] });
  await assert.rejects(host.call(request, signal), { status: 404 });
  assert.throws(() => host.update({ ...target, enabled: true }), { status: 404 });
  assert.throws(() => createComponentHost([entry, entry], { signal }), /Duplicate/);
  assert.throws(() => createComponentHost([{ ...entry, protocol: 2 }], { signal }), /protocol/);
});

test("host checks id, protocol, granted capability and enablement before loading", async () => {
  let loads = 0;
  const load = async () => { loads++; return entry.load(); };
  const entries = [{ ...entry, load }, { ...entry, load, id: "ui", capabilities: ["panel"] }];
  const host = createComponentHost(entries, { signal });
  for (const [change, status] of [
    [{ id: "../echo" }, 400], [{ id: "absent" }, 404], [{ protocol: 2 }, 409],
    [{ capability: "panel" }, 403], [{ id: "ui" }, 403],
  ]) {
    await assert.rejects(host.call({ ...request, ...change }, signal), { status });
  }
  assert.throws(() => host.update({ ...target, enabled: 0 }), { status: 400 });
  assert.throws(() => host.update({ ...target, protocol: 0, enabled: false }), { status: 409 });
  host.update({ ...target, enabled: false });
  await assert.rejects(host.call(request, signal), { status: 403 });
  assert.equal(loads, 0);
  host.update({ ...target, enabled: true });
  assert.equal(await host.call(request, signal), "hello");
  assert.equal(loads, 1);
});

test("toggles preserve absent preferences and publish only after saving", () => {
  const saves = [];
  const host = createComponentHost([entry], {
    signal,
    disabled: ["removed"],
    saveDisabled(ids) {
      if (saves.length) throw new Error("disk full");
      saves.push(ids);
    },
  });
  host.update({ ...target, enabled: false });
  host.update({ ...target, enabled: false });
  assert.deepEqual(saves, [["echo", "removed"]]);
  assert.throws(() => host.update({ ...target, enabled: true }), /disk full/);
  assert.equal(host.list().components[0].enabled, false);
});

test("a late module cannot run after disable and re-enable", async () => {
  const pending = Promise.withResolvers();
  let calls = 0;
  const host = createComponentHost([{ ...entry, load: () => pending.promise }], { signal });
  const first = host.call(request, signal);
  host.update({ ...target, enabled: false });
  host.update({ ...target, enabled: true });
  await assert.rejects(first, { status: 409 });
  pending.resolve({ call: () => ++calls });
  assert.equal(await host.call(request, signal), 1);
  assert.equal(calls, 1);
});

for (const reason of ["disable", "disconnect", "shutdown", "timeout"]) {
  test(reason + " cancels active calls even if the component ignores the signal", async () => {
    const running = Promise.withResolvers();
    const pending = Promise.withResolvers();
    const stop = new AbortController();
    const client = new AbortController();
    const load = async () => ({
      call(input, { signal }) {
        running.resolve(signal);
        return pending.promise;
      },
    });
    const host = createComponentHost([{ ...entry, load }], {
      signal: stop.signal, timeoutMs: reason === "timeout" ? 10 : undefined,
    });
    const result = host.call(request, client.signal);
    const operation = await running.promise;
    assert.equal(operation.aborted, false);
    if (reason === "disable") host.update({ ...target, enabled: false });
    if (reason === "disconnect") client.abort();
    if (reason === "shutdown") stop.abort();
    await assert.rejects(result, { status: reason === "timeout" ? 504 : 409 });
    assert.equal(operation.aborted, true);
    pending.reject(new Error("late error"));
    if (reason === "shutdown") await assert.rejects(host.call(request, signal), { status: 503 });
  });
}

test("cancel before import skips work and failures stay local", async () => {
  let loads = 0;
  const load = async () => { loads++; throw new Error("private error"); };
  const host = createComponentHost([{ ...entry, id: "broken", load }, entry], { signal });
  const broken = { ...request, id: "broken" };
  await assert.rejects(host.call(broken, AbortSignal.abort()), { status: 409 });
  assert.equal(loads, 0);
  await assert.rejects(host.call(broken, signal), { status: 500, message: "Component call failed" });
  assert.equal(await host.call(request, signal), "hello");
});

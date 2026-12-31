import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";
import { renderHook } from "../../../apps/web/src/hooks/__fixtures__/react-hook-shim.mjs";

const react = fileURLToPath(new URL("../../../apps/web/src/hooks/__fixtures__/react-hook-shim.mjs", import.meta.url));
const jiti = createJiti(import.meta.url, { tsconfigPaths: true, alias: { react } });
const { useTitleGeneration } = await jiti.import("./useTitleGeneration.ts");

function mount(t, initial = {}) {
  const host = new AbortController();
  const applied = [];
  const requests = [];
  const request = (id, signal) => {
    const { promise, resolve, reject } = Promise.withResolvers();
    requests.push({ id, signal, resolve, reject });
    return promise;
  };
  const hook = renderHook(({ sessionId, ...props }) => useTitleGeneration({
    sessionId, saved: true, hasMessages: true, ...props, signal: host.signal, onStart() {},
    onTitle: title => applied.push([sessionId, title]),
  }, request), { sessionId: "first", ...initial });
  t.after(() => hook.unmount());
  return { host, applied, requests, hook };
}

test("empty or unsaved sessions cannot start naming", async t => {
  const { requests, hook } = mount(t, { hasMessages: false });
  assert.equal(hook.result.disabled, true);
  await hook.result.generate();
  hook.rerender({ sessionId: "temporary", saved: false });
  assert.equal(hook.result.disabled, true);
  await hook.result.generate();
  assert.deepEqual(requests, []);
});

test("switching sessions cancels old work, including late replies during a second generation", async t => {
  const { requests, applied, hook } = mount(t);
  const first = hook.result.generate();
  await hook.result.generate();
  assert.equal(requests.length, 1);
  hook.rerender({ sessionId: "second" });
  assert.equal(requests[0].signal.aborted, true);
  const second = hook.result.generate();
  requests[0].resolve("Stale");
  await first;
  hook.flush();
  assert.equal(hook.result.autoNameStatus.kind, "naming");
  assert.deepEqual(applied, []);
  requests[1].resolve("Current");
  await second;
  hook.flush();
  assert.deepEqual(requests.map(r => r.id), ["first", "second"]);
  assert.deepEqual(applied, [["second", "Current"]]);
  assert.equal(hook.result.autoNameStatus.kind, "success");
});

test("provider failure leaves the name alone and disabling aborts a retry", async t => {
  const { host, requests, applied, hook } = mount(t);
  const first = hook.result.generate();
  requests[0].reject(new Error("Unavailable"));
  await first;
  hook.flush();
  assert.deepEqual(hook.result.autoNameStatus, { kind: "error", message: "Unavailable" });
  const retry = hook.result.generate();
  host.abort();
  assert.equal(requests[1].signal.aborted, true);
  requests[1].resolve("Late");
  await retry;
  await hook.result.generate();
  assert.deepEqual(applied, []);
  assert.equal(requests.length, 2);
});

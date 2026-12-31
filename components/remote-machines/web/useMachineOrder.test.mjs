import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createJiti } from "jiti";
import { renderHook } from "../../../apps/web/src/hooks/__fixtures__/react-hook-shim.mjs";

const shim = fileURLToPath(new URL("../../../apps/web/src/hooks/__fixtures__/react-hook-shim.mjs", import.meta.url));
const jiti = createJiti(import.meta.url, { tsconfigPaths: true, alias: { react: shim } });
const { useMachineOrder } = await jiti.import("./useMachineOrder.ts");

function setup(t) {
  const a = { address: "http://one" };
  const b = { address: "http://two" };
  const changes = [];
  let frame;
  globalThis.requestAnimationFrame = (callback) => { frame = callback; return 1; };
  globalThis.cancelAnimationFrame = () => { frame = undefined; };
  const hook = renderHook(() => useMachineOrder([a, b], (next) => changes.push(next)));
  t.after(() => {
    hook.unmount();
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  const list = {
    scrollTop: 0,
    setPointerCapture(id) { assert.equal(id, 1); },
    getBoundingClientRect: () => ({ top: 0, bottom: 240 }),
    querySelectorAll(selector) {
      assert.equal(selector, "[data-order-row]");
      return [80, 160].map((top) => ({ getBoundingClientRect: () => ({ top: top - list.scrollTop }) }));
    },
  };
  hook.result.listProps.ref.current = list;
  const pointer = { button: 0, isPrimary: true, pointerId: 1, preventDefault() {}, currentTarget: list };
  hook.result.start({ ...pointer, clientY: 200 }, 1);
  hook.flush();
  return { hook, pointer, a, b, changes, tick: () => { frame(); hook.flush(); } };
}

test("a quick release before the next frame drops on the actual row, even above the first remote", (t) => {
  const { hook, pointer, a, b, changes } = setup(t);
  hook.result.listProps.onPointerUp({ ...pointer, clientY: 10 });
  hook.flush();
  assert.deepEqual(changes, [[b, a]]);
  assert.equal(hook.result.dragging, false);
  assert.equal(hook.result.highlighted, b.address);
});

test("drag previews do not commit on cancellation or another finger's release", (t) => {
  const { hook, pointer, a, b, changes, tick } = setup(t);
  hook.result.listProps.onPointerMove({ ...pointer, clientY: 120 });
  tick();
  assert.deepEqual(hook.result.preview, [b, a]);
  hook.result.listProps.onPointerUp({ ...pointer, pointerId: 2, clientY: 110 });
  hook.flush();
  assert.equal(hook.result.dragging, true);
  hook.result.listProps.onPointerCancel(pointer);
  hook.flush();
  assert.equal(hook.result.dragging, false);
  assert.deepEqual(hook.result.preview, [a, b]);
  assert.deepEqual(changes, []);
});

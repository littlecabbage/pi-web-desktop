import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createJiti } from "jiti";
import { renderHook } from "../../../apps/web/src/hooks/__fixtures__/react-hook-shim.mjs";

const shim = fileURLToPath(new URL("../../../apps/web/src/hooks/__fixtures__/react-hook-shim.mjs", import.meta.url));
const jiti = createJiti(import.meta.url, { tsconfigPaths: true, alias: { react: shim } });
const { useMachineDetails, detailsPosition } = await jiti.import("./useMachineDetails.ts");

function setup(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  const hook = renderHook(useMachineDetails);
  t.after(() => {
    hook.unmount();
    delete globalThis.window;
    delete globalThis.document;
  });
  const target = { isConnected: true, matches: () => true };
  const event = { currentTarget: target, pointerType: "touch", isPrimary: true, pointerId: 1, button: 0, clientX: 75, clientY: 55 };
  const handlers = () => hook.result.bind("https://sh-01.example.com");
  const tick = (ms) => { t.mock.timers.tick(ms); hook.flush(); };
  function click(currentTarget = target, detail = 1) {
    const click = new Event("click", { cancelable: true });
    Object.defineProperties(click, { currentTarget: { value: currentTarget }, detail: { value: detail } });
    handlers().onClickCapture(click);
    hook.flush();
    return click.defaultPrevented;
  }
  return { hook, event, handlers, tick, click };
}

test("a tap opens normally and never leaves a delayed tooltip behind", (t) => {
  const { hook, event, handlers, tick, click } = setup(t);
  handlers().onPointerDown(event);
  tick(349);
  handlers().onPointerUp(event);
  assert.equal(click(), false);
  tick(300);
  assert.equal(hook.result.active, null);
});

test("a long press stays visible on release and consumes just that click, including links", (t) => {
  const { hook, event, handlers, tick, click } = setup(t);
  handlers().onPointerDown(event);
  tick(350);
  assert.equal(hook.result.active.address, "https://sh-01.example.com");
  handlers().onPointerUp(event);
  assert.equal(click(), true);
  assert.ok(hook.result.active);
  handlers().onPointerDown(event);
  handlers().onPointerUp(event);
  assert.equal(click(), false);
  assert.equal(hook.result.active, null);
});

test("a missing synthetic click does not suppress another shortcut or a keyboard click", (t) => {
  const { event, handlers, tick, click } = setup(t);
  for (const [target, detail] of [[{}, 1], [event.currentTarget, 0]]) {
    handlers().onPointerDown(event);
    tick(350);
    handlers().onPointerUp(event);
    assert.equal(click(target, detail), false);
  }
});

test("scroll, pointer cancellation and unmount cancel a pending press", (t) => {
  const { hook, event, handlers, tick } = setup(t);
  handlers().onPointerDown(event);
  handlers().onPointerMove({ ...event, clientX: 85 });
  tick(500);
  assert.equal(hook.result.active, null);
  handlers().onPointerDown(event);
  handlers().onPointerCancel(event);
  tick(500);
  assert.equal(hook.result.active, null);
  handlers().onPointerDown(event);
  hook.unmount();
  tick(500);
  assert.equal(hook.result.active, null);
});

test("keyboard dismisses details before global Escape, hover closes on scroll", (t) => {
  const { hook, event, handlers, tick } = setup(t);
  handlers().onFocus(event);
  hook.flush();
  assert.ok(hook.result.active);
  const escape = Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" });
  window.dispatchEvent(escape);
  hook.flush();
  assert.ok(escape.defaultPrevented);
  assert.equal(hook.result.active, null);
  const mouse = { ...event, pointerType: "mouse", buttons: 0 };
  handlers().onPointerEnter(mouse);
  tick(300);
  assert.equal(hook.result.active, null, "the drawer sliding under a stationary mouse must not cover its controls");
  handlers().onPointerMove(mouse);
  tick(300);
  assert.ok(hook.result.active);
  window.dispatchEvent(new Event("scroll"));
  hook.flush();
  assert.equal(hook.result.active, null);
});

test("details stay inside the viewport and flip above or left when space is tight", () => {
  const button = { left: 312, top: 660, right: 364, bottom: 736, width: 52, height: 76 };
  const card = { width: 278, height: 112 };
  const phone = detailsPosition(button, card, true, 390, 780);
  assert.ok(phone.left >= 8 && phone.left + card.width <= 382);
  assert.ok(phone.top + card.height < button.top);
  const right = detailsPosition(button, card, false, 390, 760);
  assert.ok(right.left + card.width < button.left);
  assert.ok(right.top + card.height <= 752);
});

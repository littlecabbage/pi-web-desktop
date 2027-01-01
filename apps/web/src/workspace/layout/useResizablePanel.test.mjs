import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createJiti } from "jiti";

// The hook runs here against a stand-in for React's hooks (one component,
// effects after each render), a window whose size is a variable and Maps for
// both stores, so what each path shows and saves can be played out.
const shimPath = fileURLToPath(new URL("../../hooks/__fixtures__/react-hook-shim.mjs", import.meta.url));
const jiti = createJiti(import.meta.url, { tsconfigPaths: true, alias: { react: shimPath } });
const { renderHook } = await import(pathToFileURL(shimPath).href);
const { useResizablePanel } = await jiti.import("./useResizablePanel.ts");

function emitter(extra = {}) {
  const listeners = new Map();
  return {
    ...extra,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    emit(type, event = {}) { for (const fn of [...(listeners.get(type) ?? [])]) fn(event); },
  };
}

const KEY = "test-panel-width";
function storage() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
  };
}
globalThis.document = emitter({ body: { style: { cursor: "", userSelect: "" } } });

let mounted = null;

function mount({ room, storedWidth, tabWidth, growthDirection = "right" }) {
  mounted?.unmount();
  globalThis.window = emitter({ localStorage: storage(), sessionStorage: storage() });
  if (storedWidth !== undefined) window.localStorage.setItem(KEY, String(storedWidth));
  if (tabWidth !== undefined) window.sessionStorage.setItem(KEY, String(tabWidth));
  const widths = [];
  const options = {
    ariaLabel: "Resize",
    cssVariable: "--test-width",
    defaultWidth: 240,
    getMaxWidth: () => room,
    growthDirection,
    maxWidth: 800,
    minWidth: 120,
    storageKey: KEY,
    widthRef: { current: 240 },
  };
  const view = renderHook(() => {
    const panel = useResizablePanel(options);
    widths.push(panel.width);
    return panel;
  });
  mounted = view;
  const resize = (nextRoom) => {
    room = nextRoom;
    window.emit("resize");
    view.flush();
  };
  const key = (name, shiftKey = false) => {
    view.result.separatorProps.onKeyDown({ key: name, shiftKey, preventDefault() {} });
    view.flush();
  };
  return {
    view, resize, key, widths,
    shown: () => view.result.width,
    saved: () => window.localStorage.getItem(KEY),
    tab: () => window.sessionStorage.getItem(KEY),
  };
}

test("by default a clamp sticks in this window without changing the browser default", () => {
  const panel = mount({ storedWidth: 400, room: 300 });
  assert.equal(panel.shown(), 300);
  assert.equal(panel.tab(), "300");
  assert.equal(panel.saved(), "400");
  panel.resize(250);
  assert.equal(panel.shown(), 250);
  assert.equal(panel.tab(), "250");
  assert.equal(panel.saved(), "400");
  panel.resize(600);
  assert.equal(panel.shown(), 250);
  panel.key("ArrowRight");
  assert.equal(panel.saved(), "262");
  assert.equal(panel.tab(), "262");
});

test("reload restores the tab width before the browser default", () => {
  for (const growthDirection of ["left", "right"]) {
    const panel = mount({ storedWidth: 400, tabWidth: 320, room: 600, growthDirection });
    assert.equal(panel.widths[0], 320);
    assert.equal(panel.shown(), 320);
    assert.equal(panel.saved(), "400");
    assert.equal(panel.tab(), "320");
  }
});

test("arrow keys follow the panel edge and Home, End and Enter resize or reset it", () => {
  for (const [growthDirection, grow, shrink] of [
    ["right", "ArrowRight", "ArrowLeft"],
    ["left", "ArrowLeft", "ArrowRight"],
  ]) {
    const panel = mount({ room: 600, growthDirection });
    assert.equal(panel.view.result.separatorProps["aria-orientation"], "vertical");
    panel.key("ArrowDown");
    assert.equal(panel.saved(), null);
    panel.key(grow, true);
    assert.equal(panel.shown(), 272);
    panel.key(shrink);
    assert.equal(panel.saved(), "260");
    panel.key("End");
    assert.equal(panel.saved(), "600");
    panel.key("Home");
    assert.equal(panel.saved(), "120");
    panel.key("Enter");
    assert.equal(panel.shown(), 240);
    assert.equal(panel.tab(), "240");
    assert.equal(panel.saved(), "240");
  }
});

const separatorTarget = {
  focus() {},
  setPointerCapture() {},
  hasPointerCapture: () => false,
  releasePointerCapture() {},
  setAttribute() {},
};
const pointer = (clientX) => ({
  pointerId: 1, pointerType: "mouse", button: 0, buttons: 1, clientX,
  currentTarget: separatorTarget, preventDefault() {}, stopPropagation() {},
});

test("dragging either panel saves its width on release and double-click resets it", () => {
  for (const [growthDirection, delta] of [["right", 60], ["left", -60]]) {
    const panel = mount({ room: 500, growthDirection });
    const props = () => panel.view.result.separatorProps;
    props().onPointerDown(pointer(100));
    panel.view.flush();
    assert.equal(document.body.style.cursor, "col-resize");
    props().onPointerMove(pointer(100 + delta));
    panel.resize(450);
    assert.equal(panel.shown(), 300);
    assert.equal(panel.saved(), null);
    props().onPointerMove(pointer(100 + 2 * delta));
    props().onPointerUp(pointer(100 + 2 * delta));
    panel.view.flush();
    assert.equal(panel.shown(), 360);
    assert.equal(panel.saved(), "360");
    assert.equal(panel.tab(), "360");
    assert.equal(document.body.style.cursor, "");
    props().onDoubleClick();
    panel.view.flush();
    assert.equal(panel.shown(), 240);
    assert.equal(panel.saved(), "240");
    assert.equal(panel.tab(), "240");
  }
});

test("a click on the separator does not replace the browser default", () => {
  const panel = mount({ storedWidth: 400, room: 300 });
  panel.view.result.separatorProps.onPointerDown(pointer(100));
  panel.view.flush();
  panel.view.result.separatorProps.onPointerUp(pointer(100));
  panel.view.flush();
  assert.equal(panel.shown(), 300);
  assert.equal(panel.tab(), "300");
  assert.equal(panel.saved(), "400");
});

test("the saved size is there from the first render, not after a restore", () => {
  const panel = mount({ storedWidth: 400, room: 380 });
  assert.deepEqual([...new Set(panel.widths)], [380]);
});

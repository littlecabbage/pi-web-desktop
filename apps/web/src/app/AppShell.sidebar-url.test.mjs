import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";
import { getInitialNavigation } from "./navigation/initial-navigation.ts";
import { sidebarOpenAtBreakpoint } from "../workspace/sidebar/sidebar-open.ts";
import { renderHook } from "../hooks/__fixtures__/react-hook-shim.mjs";

const shim = fileURLToPath(new URL("../hooks/__fixtures__/react-hook-shim.mjs", import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { react: shim } });
const { browserAddress, useAddressQuery, useSidebarAddress } = await jiti.import("./navigation/browser-address.ts");

function mount(t, search, mobile = false) {
  const win = new EventTarget();
  const changes = [];
  win.location = new URL("https://pi.test/app/" + search);
  win.history = {
    replaceState(_, __, url) {
      changes.push(url);
      win.location = new URL(url, win.location);
    },
  };
  Object.defineProperty(win, "localStorage", { get: () => assert.fail("sidebar choice belongs to the URL") });
  const previous = globalThis.window;
  globalThis.window = win;
  let hook;
  t.after(() => {
    try {
      hook?.unmount();
    } finally {
      if (previous) globalThis.window = previous;
      else delete globalThis.window;
    }
  });
  const initial = sidebarOpenAtBreakpoint(mobile, !getInitialNavigation(win.location.searchParams).sidebarCollapsed);
  hook = renderHook(({ open }) => useSidebarAddress(useAddressQuery(), mobile, open), { open: initial });
  return { win, initial, changes, toggle: open => hook.rerender({ open }), flush: hook.flush };
}

test("the sidebar's open state goes into this tab's address", t => {
  const { changes, toggle } = mount(t, "?session=a");
  toggle(false);
  toggle(true);
  assert.deepEqual(changes, ["/app/?session=a&sidebar=collapsed", "/app/?session=a"]);
});

test("the query is one of the effect's inputs, so a session pick cannot drop it", t => {
  const { win, flush } = mount(t, "?session=a&sidebar=collapsed");
  for (const query of ["?session=b", "?cwd=%2Fwork"]) {
    browserAddress.replace(query);
    flush();
    assert.equal(win.location.search, query + "&sidebar=collapsed");
  }
});

test("a phone's drawer never writes the choice", t => {
  const { changes, toggle, initial } = mount(t, "?session=a", true);
  assert.equal(initial, false);
  toggle(true);
  toggle(false);
  assert.deepEqual(changes, []);
});

test("no store is involved: the decision is the address alone", t => {
  const { initial, changes, toggle } = mount(t, "");
  assert.equal(initial, true);
  toggle(false);
  toggle(true);
  assert.deepEqual(changes, ["/app/?sidebar=collapsed", "/app/"]);
});

test("a reload reads the address on the first render, so nothing flashes", t => {
  const { initial, changes } = mount(t, "?sidebar=collapsed");
  assert.equal(initial, false);
  assert.deepEqual(changes, []);
});

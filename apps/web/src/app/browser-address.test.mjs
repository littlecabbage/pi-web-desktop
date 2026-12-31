import assert from "node:assert/strict";
import test from "node:test";
import { browserAddress } from "./browser-address.ts";

test("replacing a session preserves Back layers and only signals an actual address change", t => {
  const original = globalThis.window;
  t.after(() => {
    if (original) globalThis.window = original;
    else delete globalThis.window;
  });
  const win = globalThis.window = new EventTarget();
  const state = { page: 3 };
  win.location = new URL("http://127.0.0.1/?session=previous");
  const changes = [];
  win.history = {
    state,
    replaceState(next, _, url) {
      assert.equal(next, state);
      win.location = new URL(url, win.location);
      changes.push(win.location.search);
    },
  };
  win.addEventListener("popstate", () => changes.push("Back"));
  win.addEventListener("pi-web:address", () => changes.push("Address"));
  browserAddress.replace("?session=previous", { scroll: false });
  browserAddress.replace("?session=local", { scroll: false });
  browserAddress.replace("/?session=local");
  assert.deepEqual(changes, ["?session=local", "Address"]);
});

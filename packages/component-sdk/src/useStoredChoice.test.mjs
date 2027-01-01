import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createContext, Script } from "node:vm";
import ts from "typescript";

const KEY = "test:choice";
const source = readFileSync(new URL("./useStoredChoice.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
});
const script = new Script(outputText);

// Isolate the browser storage and subscribe once per mounted consumer.
function fixture({ initial = {}, blocked = false, server = false } = {}) {
  const stored = new Map(Object.entries(initial));
  const events = new Map();
  let unsubscribe = null;
  let notifications = 0;
  const storage = {
    getItem(key) { if (blocked) throw new Error("blocked"); return stored.get(key) ?? null; },
    setItem(key, value) { if (blocked) throw new Error("blocked"); stored.set(key, value); },
  };
  const react = {
    useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot) {
      if (server) return getServerSnapshot();
      unsubscribe ??= subscribe(() => notifications++);
      return getSnapshot();
    },
  };
  const exports = {};
  const context = createContext({
    exports,
    require(id) {
      assert.equal(id, "react");
      return react;
    },
    ...(!server && {
      window: {
        localStorage: storage,
        addEventListener(type, listener) { assert.equal(events.has(type), false); events.set(type, listener); },
        removeEventListener(type, listener) { assert.equal(events.get(type), listener); events.delete(type); },
      },
    }),
  });
  script.runInContext(context);
  return {
    ...exports.createStoredChoice(KEY, (raw) => raw === "dark" ? "dark" : "light", "light"),
    stored,
    events,
    get notifications() { return notifications; },
    unmount() { unsubscribe?.(); unsubscribe = null; },
  };
}

test("missing or invalid choices are parsed without rewriting storage", () => {
  for (const initial of [{}, { [KEY]: "unknown" }]) {
    const store = fixture({ initial });
    assert.equal(store.get(), "light");
    assert.equal(store.use(), "light");
    assert.deepEqual(Object.fromEntries(store.stored), initial);
  }
});

test("the server renders the default without touching browser APIs", () => {
  const store = fixture({ server: true, initial: { [KEY]: "dark" } });
  assert.equal(store.use(), "light");
});

test("a saved choice is restored, and a new one is saved and announced", () => {
  const store = fixture({ initial: { [KEY]: "dark" } });
  assert.equal(store.use(), "dark");
  store.set("light");
  assert.equal(store.use(), "light");
  assert.equal(store.stored.get(KEY), "light");
  assert.equal(store.notifications, 1);
  store.set("light");
  assert.equal(store.notifications, 1, "the same choice again changes nothing");
});

test("another tab's choice for this key, or a cleared storage, is followed", () => {
  const store = fixture();
  assert.equal(store.use(), "light");
  const onStorage = store.events.get("storage");
  store.stored.set(KEY, "dark");
  onStorage({ key: "test:other" });
  assert.equal(store.use(), "light", "another key is not this choice");
  assert.equal(store.notifications, 0);
  onStorage({ key: KEY });
  assert.equal(store.use(), "dark");
  assert.equal(store.notifications, 1);
  store.stored.clear();
  onStorage({ key: null });
  assert.equal(store.use(), "light");
  assert.equal(store.notifications, 2);
  store.unmount();
  assert.equal(store.events.size, 0, "the last consumer stops listening");
});

test("a choice made while nobody listened is read again by the next consumer", () => {
  const store = fixture();
  assert.equal(store.use(), "light");
  store.unmount();
  store.stored.set(KEY, "dark");
  assert.equal(store.use(), "dark");
});

test("blocked storage leaves the default, and a choice still applies for the page", () => {
  const store = fixture({ blocked: true });
  assert.equal(store.use(), "light");
  store.set("dark");
  assert.equal(store.use(), "dark");
  assert.equal(store.notifications, 1);
});

test("a choice that could not be saved still applies when the last consumer unmounts and another mounts", () => {
  const store = fixture({ blocked: true });
  assert.equal(store.use(), "light");
  store.set("dark");
  store.unmount();
  assert.equal(store.use(), "dark");
});

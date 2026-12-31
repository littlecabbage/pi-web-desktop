import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const {
  getPreferredToolPreset,
  setPreferredToolPreset,
} = await jiti.import("./tool-preset-preference.ts");
const { TOOL_PRESET_VALUES } = await jiti.import("./tool-presets.ts");
const { scopedStorage } = await jiti.import("../apps/web/src/storage/migration/storage.ts");
const { NIGHTLY_STORAGE_PREFIX } = await jiti.import("../apps/web/src/storage/migration/legacy.ts");

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
  };
}

const KEY = "pi-web:tool-preset-by-project";
const stored = (map) => createStorage({ [KEY]: JSON.stringify(map) });

test("a project with no pick, or an invalid one, starts on the configured preset", () => {
  // Never having picked must not pin pi-web's built-ins over settings.json (#700).
  assert.equal(getPreferredToolPreset("/a", createStorage()), "configured");
  assert.equal(getPreferredToolPreset("/a", stored({ "/a": "legacy-value" })), "configured");
  assert.equal(getPreferredToolPreset("/a", createStorage({ [KEY]: "not json" })), "configured");
  assert.equal(getPreferredToolPreset("constructor", stored({})), "configured", "only the map's own keys");
  assert.equal(getPreferredToolPreset("/a", stored({ "/a": "full" })), "full");
});

test("a pick in one project never reaches another (#2204)", () => {
  const storage = createStorage();
  setPreferredToolPreset("/a", "full", storage);
  assert.equal(getPreferredToolPreset("/b", storage), "configured");
  setPreferredToolPreset("/b", "read-only", storage);
  assert.equal(getPreferredToolPreset("/a", storage), "full");
  assert.equal(getPreferredToolPreset("/b", storage), "read-only");
});

const currentKey = "pi-web-desktop:tool-preset-by-project";
const nightlyKey = NIGHTLY_STORAGE_PREFIX + "tool-preset-by-project";

test("same-origin upgrade merges only valid restrictions per project and prefers this browser's choices", () => {
  const upstream = JSON.stringify({
    "/shared": "none", "/existing": "read-only", "/configured": "none", "/read": "read-only", "/chat": "none",
    "/full": "full", "/defaults": "default", "/config": "configured", "/other": "other", "/array": ["none"],
    "": "none", " ": "none", "\n": "read-only", ["x".repeat(4097)]: "none",
    ["__proto__"]: "none", constructor: "none", prototype: "none",
  });
  const nightly = JSON.stringify({ "/shared": "read-only", "/existing": "none", "c:\\work": "none", "/extra": "full" });
  const raw = createStorage({ [KEY]: upstream, [nightlyKey]: nightly,
    [currentKey]: JSON.stringify({ "/existing": "full", "/configured": "configured" }) });
  const scoped = scopedStorage(raw);
  const expected = { "/existing": "full", "/configured": "configured", "/shared": "read-only", "c:\\work": "none",
    "/read": "read-only", "/chat": "none" };
  for (const [project, value] of Object.entries(expected)) assert.equal(getPreferredToolPreset(project, scoped), value);
  assert.equal(getPreferredToolPreset("/full", scoped), "configured");
  assert.deepEqual(JSON.parse(raw.getItem(currentKey)), expected);
  setPreferredToolPreset("/read", "default", scoped);
  assert.equal(getPreferredToolPreset("/read", scoped), "default");
  raw.values.delete(currentKey);
  assert.equal(getPreferredToolPreset("/read", scoped), "configured", "migration does not replay after a reset");
  assert.equal(raw.getItem(KEY), upstream);
  assert.equal(raw.getItem(nightlyKey), nightly);
});

test("the first browser write preserves other projects and a refused copy never relaxes a restriction", () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const localStorage = stored({ "/read": "read-only", "/chat": "none", "/override": "none" });
  const write = localStorage.setItem;
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage } });
  try {
    localStorage.setItem = () => { throw new Error("quota"); };
    assert.equal(getPreferredToolPreset("/read"), "read-only");
    assert.equal(getPreferredToolPreset("/chat"), "none");
    localStorage.setItem = write;
    setPreferredToolPreset("/override", "configured");
    assert.deepEqual(JSON.parse(localStorage.getItem(currentKey)), { "/read": "read-only", "/chat": "none", "/override": "configured" });
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else delete globalThis.window;
  }
});

test("invalid maps cannot supply presets, and a nightly marker retires upstream restrictions", () => {
  for (const invalid of ["{", "null", '["none"]', '"read-only"']) {
    const raw = createStorage({ [KEY]: invalid });
    assert.equal(getPreferredToolPreset("0", scopedStorage(raw)), "configured");
    assert.equal(raw.getItem(currentKey), null);
  }
  const raw = stored({ "/old": "none" });
  raw.setItem(NIGHTLY_STORAGE_PREFIX + "migrated:tool-preset-by-project", "1");
  raw.setItem(nightlyKey, JSON.stringify({ "/new": "read-only" }));
  const scoped = scopedStorage(raw);
  assert.equal(getPreferredToolPreset("/old", scoped), "configured");
  assert.equal(getPreferredToolPreset("/new", scoped), "read-only");
});

test("the old pick for every project is not read: it hid each project's own defaultTools", () => {
  assert.equal(getPreferredToolPreset("/a", createStorage({ "pi-tool-preset": "full" })), "configured");
});

test("round-trips every supported tool preset", () => {
  const storage = createStorage();
  for (const preset of TOOL_PRESET_VALUES) {
    setPreferredToolPreset("/a", preset, storage);
    assert.equal(getPreferredToolPreset("/a", storage), preset);
  }
});

test("falls back safely when browser storage is unavailable", () => {
  const unavailable = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
  };

  assert.equal(getPreferredToolPreset("/a", unavailable), "configured");
  assert.doesNotThrow(() => setPreferredToolPreset("/a", "full", unavailable));
  assert.equal(getPreferredToolPreset("/a", null), "configured");
  assert.doesNotThrow(() => setPreferredToolPreset("/a", "full", null));
});

test("falls back when accessing window.localStorage throws", () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const blockedWindow = {};
  Object.defineProperty(blockedWindow, "localStorage", {
    get() { throw new DOMException("blocked", "SecurityError"); },
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: blockedWindow,
  });

  try {
    assert.equal(getPreferredToolPreset("/a"), "configured");
    assert.doesNotThrow(() => setPreferredToolPreset("/a", "full"));
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else delete globalThis.window;
  }
});

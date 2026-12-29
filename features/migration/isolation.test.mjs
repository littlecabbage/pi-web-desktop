import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { getSessionUiStatePath, readSessionUiState, updateSessionUiState } = await jiti.import("../../lib/session-ui-state.ts");
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "pi-wb-state-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { old: join(dir, "pi-web-session-state.json"), path: getSessionUiStatePath(dir) };
}

const legacy = JSON.stringify({ version: 1, revision: 7, sessions: { a: { pinnedAt: 3 }, b: { archivedAt: 4 } },
  projects: { p: { root: "/p", pinnedAt: 2 } }, projectOrder: ["p"], projectNames: { p: "Project" }, unrelated: true });

test("the first read imports normalized sidebar state and never shares subsequent writes", async (t) => {
  const { old, path } = fixture(t);
  writeFileSync(old, legacy);
  const state = readSessionUiState(path);
  assert.deepEqual(state.sessions, JSON.parse(legacy).sessions);
  assert.equal(state.projects.p.pinnedAt, 2);
  assert.deepEqual(state.projectOrder, ["p"]);
  assert.equal(state.projectNames.p, "Project");
  assert.equal(JSON.parse(readFileSync(path, "utf8")).unrelated, undefined);
  await updateSessionUiState({ action: "set", ids: ["a"], pinned: false }, path);
  assert.equal(readFileSync(old, "utf8"), legacy);
  assert.equal(readSessionUiState(path).sessions.a, undefined);
});

test("a write before any read preserves pins and revision; broken old data is left alone", async (t) => {
  for (const text of [legacy, "{", '{"version":2}']) {
    const { old, path } = fixture(t);
    writeFileSync(old, text);
    const result = await updateSessionUiState({ action: "set", ids: ["c"], archived: true }, path);
    assert.equal(result.revision, text === legacy ? 8 : 1);
    assert.equal(result.sessions.a?.pinnedAt, text === legacy ? 3 : undefined);
    assert.equal(readFileSync(old, "utf8"), text);
  }
});

test("the worker reads and retires only its own versioned static caches", async () => {
  const handlers = new Map();
  const current = "pi-wb-desktop-static-test";
  const removed = [];
  const reads = [];
  globalThis.self = { location: new URL("https://example.test/sw.js?v=test"), clients: { claim() {} },
    addEventListener: (name, cb) => handlers.set(name, cb) };
  globalThis.caches = {
    keys: async () => [current, "pi-web-static-test", "pi-wb-desktop-static-old", "unrelated"],
    delete: (key) => removed.push(key),
    match: async (_, options) => { reads.push(options.cacheName); return new Response("cached"); },
  };
  globalThis.fetch = async () => { throw new Error("offline"); };
  await import("../../public/sw.js");
  await new Promise((resolve) => handlers.get("activate")({ waitUntil: resolve }));
  assert.deepEqual(removed, ["pi-wb-desktop-static-old"]);
  for (const mode of ["navigate", "cors"]) {
    await new Promise((resolve) => handlers.get("fetch")({ respondWith: resolve, request: {
      url: "https://example.test/icons/icon-192.png", method: "GET", mode,
    } }));
  }
  assert.deepEqual(reads, [current, current]);
});

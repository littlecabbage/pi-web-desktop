import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { getSessionUiStatePath, readSessionUiState, updateSessionUiState } = await jiti.import("../../../../server/src/services/sessions/session-ui-state.ts");
const { previousName } = await jiti.import("../../../../../bin/legacy-identifiers.mjs");
const NIGHTLY_STATE_FILENAME = previousName + "-session-state.json";
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "pi-web-desktop-state-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = getSessionUiStatePath(dir);
  assert.equal(path, join(dir, "pi-web-desktop-session-state.json"));
  return { old: join(dir, "pi-web-session-state.json"), nightly: join(dir, NIGHTLY_STATE_FILENAME), path };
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

test("nightly state wins over upstream on the first write and neither old file changes", async (t) => {
  const { old, nightly, path } = fixture(t);
  const previous = JSON.stringify({ version: 1, revision: 11, sessions: { n: { pinnedAt: 5 } }, readAt: { n: 12 } });
  writeFileSync(old, legacy);
  writeFileSync(nightly, previous);
  const next = await updateSessionUiState({ action: "set", ids: ["c"], archived: true }, path);
  assert.equal(next.revision, 12);
  assert.equal(next.sessions.a, undefined);
  assert.equal(next.sessions.n.pinnedAt, 5);
  assert.equal(next.readAt.n, 12);
  assert.equal(readFileSync(old, "utf8"), legacy);
  assert.equal(readFileSync(nightly, "utf8"), previous);
});

test("empty or broken nightly state cannot restore upstream flags; a current file always wins", (t) => {
  for (const text of ['{"version":1,"revision":9,"sessions":{}}', "{"]) {
    const { old, nightly, path } = fixture(t);
    writeFileSync(old, legacy);
    writeFileSync(nightly, text);
    assert.deepEqual(readSessionUiState(path).sessions, {});
    assert.equal(readFileSync(nightly, "utf8"), text);
    writeFileSync(path, '{"version":1,"revision":12,"sessions":{}}');
    writeFileSync(nightly, legacy);
    assert.equal(readSessionUiState(path).revision, 12);
    assert.deepEqual(readSessionUiState(path).sessions, {});
  }
});

test("the worker reads and retires only its own versioned static caches", async () => {
  const handlers = new Map();
  const current = "pi-web-desktop-static-test";
  const removed = [];
  const reads = [];
  globalThis.self = { location: new URL("https://example.test/sw.js?v=test"), clients: { claim() {} },
    addEventListener: (name, cb) => handlers.set(name, cb) };
  globalThis.caches = {
    keys: async () => [current, "pi-web-static-test", "pi-web-desktop-static-old", "unrelated"],
    delete: (key) => removed.push(key),
    match: async (_, options) => { reads.push(options.cacheName); return new Response("cached"); },
  };
  globalThis.fetch = async () => { throw new Error("offline"); };
  await import("../../../../../public/sw.js");
  await new Promise((resolve) => handlers.get("activate")({ waitUntil: resolve }));
  assert.deepEqual(removed, ["pi-web-desktop-static-old"]);
  for (const mode of ["navigate", "cors"]) {
    await new Promise((resolve) => handlers.get("fetch")({ respondWith: resolve, request: {
      url: "https://example.test/icons/icon-192.png", method: "GET", mode,
    } }));
  }
  assert.deepEqual(reads, [current, current]);
});

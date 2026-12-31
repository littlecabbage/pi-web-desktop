import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createSessionUiStateStore } from "../src/storage/session-ui-state.ts";
import { STATE_FILENAME } from "../src/storage/seed-session-state.ts";

function fixture(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), "pi-core-sidebar-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, STATE_FILENAME);
  const files = {
    defaultPath: () => path,
    nightlyFilename: "nightly.json",
    readRegularFileText: file => fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined,
    withLock: async (_, edit) => edit(),
  };
  return { dir, path, files };
}

test("a first import never replaces a competing writer, and the pending edit uses the winner", async t => {
  const { files, path, dir } = fixture(t);
  const nightly = join(dir, files.nightlyFilename);
  const old = JSON.stringify({ version: 1, revision: 7, sessions: { cleared: { archivedAt: 1 } } });
  fs.writeFileSync(nightly, old);
  const winner = { version: 1, revision: 8, sessions: { keep: { pinnedAt: 2 } }, projects: {}, readAt: { keep: 3 } };
  const store = createSessionUiStateStore({
    ...files,
    readRegularFileText(file) {
      const text = files.readRegularFileText(file);
      // Publish after the import has found the old file but before its create-only link.
      if (file === nightly) fs.writeFileSync(path, JSON.stringify(winner), { flag: "wx" });
      return text;
    },
  });
  const result = await store.updateSessionUiState({ action: "rename-project", projectKey: "/p", name: "New" });
  assert.deepEqual(result, { ...winner, revision: 9, projectNames: { "/p": "New" } });
  assert.deepEqual(createSessionUiStateStore(files).readSessionUiState(), result);
  assert.equal(fs.readFileSync(nightly, "utf8"), old);
  assert.equal(fs.readdirSync(dir).length, 2);
});

test("a failed atomic replace exposes neither the new revision nor the edit, even after restart", async t => {
  const { files, path, dir } = fixture(t);
  const store = createSessionUiStateStore(files);
  const before = await store.updateSessionUiState({ action: "set", ids: ["keep"], pinned: true });
  const bytes = fs.readFileSync(path);
  const request = { action: "rename-project", projectKey: "/p", name: "New" };
  const rename = fs.renameSync;
  const blocked = t.mock.method(fs, "renameSync", (source, target) => {
    if (target === path) throw Object.assign(new Error("interrupted"), { code: "EIO" });
    return rename(source, target);
  });
  syncBuiltinESMExports();
  try {
    await assert.rejects(store.updateSessionUiState(request), { code: "EIO" });
  } finally {
    blocked.mock.restore();
    syncBuiltinESMExports();
  }
  assert.deepEqual(fs.readFileSync(path), bytes);
  assert.deepEqual(fs.readdirSync(dir), [STATE_FILENAME]);
  assert.equal(store.getSessionUiStateRevision(), before.revision);
  const restarted = createSessionUiStateStore(files);
  assert.deepEqual(restarted.readSessionUiState(), before);
  assert.deepEqual(await restarted.updateSessionUiState(request), {
    ...before, revision: before.revision + 1, projectNames: { "/p": "New" },
  });
});

import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { jsx: { runtime: "automatic" }, tsconfigPaths: true });
const { listingOnRefresh } = await jiti.import("./directory.ts");
const { gitStatusMessage } = await jiti.import("../../git/GitChangesPanel.tsx");

const folder = (state) => ({ open: true, loaded: false, loading: false, failed: false, ...state });

test("a refresh lists an open folder again and makes a collapsed one list when opened", () => {
  assert.equal(listingOnRefresh(folder({ loaded: true })), "list");
  assert.equal(listingOnRefresh(folder({ loaded: true, open: false })), "forget");
});

test("a refresh asks again for an open folder whose listing failed", () => {
  // Opened offline: "Failed to fetch" stayed under it until it was closed and
  // opened again, though focus and the network coming back refresh the tree.
  assert.equal(listingOnRefresh(folder({ failed: true })), "list");
  // Not while its listing is on the way, nor for a collapsed one: opening it lists.
  assert.equal(listingOnRefresh(folder({ failed: true, loading: true })), null);
  assert.equal(listingOnRefresh(folder({ failed: true, open: false })), null);
  assert.equal(listingOnRefresh(folder({})), null);
});

test("a dedicated Git view distinguishes loading, errors, non-repositories, clean and changed projects", () => {
  assert.equal(gitStatusMessage(undefined), "files.loading");
  assert.equal(gitStatusMessage(null), "files.gitStatusFailed");
  assert.equal(gitStatusMessage({ isGitRepository: false, files: [] }), "files.notGitRepository");
  assert.equal(gitStatusMessage({ isGitRepository: true, files: [] }), "files.gitClean");
  assert.equal(gitStatusMessage({ isGitRepository: true, files: [{ filePath: "/repo/index.js" }] }), null);
});

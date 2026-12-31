import assert from "node:assert/strict";
import test from "node:test";
import { createSessionCatalog } from "../src/sessions/catalog.ts";
import { branchHolds, historyPage } from "../src/sessions/history.ts";

function catalog(scan, host = {}) {
  return createSessionCatalog(host, {
    scan, watchMembership() {}, rememberPath() {}, readFamily: () => null,
    firstMessage: text => text,
    resolveProject: async cwd => ({ projectRoot: cwd, branch: null, isWorktree: false, isTopLevel: false }),
  });
}

const options = { summary: false, force: false };
const disk = {
  id: "first", cwd: "/project", path: "/sessions/first.jsonl", created: new Date(0),
  modified: new Date(1), messageCount: 2, firstMessage: "on disk",
};

test("an invalidation during a shared scan refreshes its rows without hiding the change from the caller", async () => {
  const host = {};
  const firstScan = Promise.withResolvers();
  let scans = 0;
  const scan = async () => ++scans === 1 ? firstScan.promise : [disk];
  const sidebar = catalog(scan, host);
  const otherRoute = catalog(scan, host);
  const pending = sidebar.list(options, () => []);
  const concurrent = otherRoute.listAllSessions();
  assert.equal(scans, 1);
  otherRoute.invalidateSessionListCache();
  firstScan.resolve([]);
  const { sessions, sessionListVersion } = await pending;
  assert.deepEqual(sessions, await concurrent);
  assert.equal(sessions[0].firstMessage, "on disk");
  assert.equal(scans, 2);
  assert.ok(sessionListVersion < sidebar.getSessionListVersion());
});

test("a transient prompt survives summary reads and is replaced once when it reaches disk", async () => {
  const source = catalog(async options => options?.deferDetails ? [] : [disk]);
  const live = () => [{ ...disk, created: disk.created.toISOString(), modified: disk.modified.toISOString(),
    transient: true, messageCount: 1, firstMessage: "in flight" }];
  const before = await source.list({ ...options, summary: true }, live);
  assert.deepEqual(before.sessions.map(s => [s.id, s.firstMessage, s.transient]), [["first", "in flight", true]]);
  const after = await source.list(options, live);
  assert.deepEqual(after.sessions.map(s => [s.id, s.firstMessage, s.transient]), [["first", "on disk", false]]);
});

test("an empty or already cancelled search never starts a cold catalogue scan", async () => {
  const source = catalog(() => assert.fail("unnecessary session scan"));
  for (const [query, signal] of [["", new AbortController().signal], ["hello", AbortSignal.abort()]]) {
    assert.deepEqual(await source.search(query, signal), { results: [], truncated: false });
  }
});

test("history reaches a search target on the selected branch and keeps IDs aligned across a hidden exchange", () => {
  const message = (id, parentId, role, content) => ({
    id, parentId, type: "message", message: { role, content, stopReason: "stop" },
  });
  const entries = [
    message("old", null, "user", "old"),
    message("hit", "old", "user", "hit"),
    message("other", "old", "user", "other branch"),
    message("blank", "hit", "user", " "),
    message("empty", "blank", "assistant", []),
    message("tip", "empty", "user", "latest"),
  ];
  assert.equal(branchHolds(entries, "tip", "other"), false);
  const project = entry => entry.message;
  const page = historyPage(entries, "tip", { through: "hit", tail: 1 }, project, project);
  assert.deepEqual(page.entryIds, ["hit", "tip"]);
  assert.deepEqual(page.messages.map(m => m.content), ["hit", "latest"]);
  assert.equal(page.turnsBefore, 1);
  const previous = historyPage(entries, page.oldestEntryId, { tail: 1, excludeLeaf: true }, project, project);
  assert.deepEqual(previous.entryIds, ["old"]);
  assert.equal(previous.hasMore, false);
});

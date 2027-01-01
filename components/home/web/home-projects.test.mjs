import assert from "node:assert/strict";
import "../../../apps/web/src/__fixtures__/css-modules.mjs";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { jsx: { runtime: "automatic" }, tsconfigPaths: true });
const React = await jiti.import("react");
const { renderToStaticMarkup } = await jiti.import("react-dom/server");
const { I18nProvider } = await jiti.import("@web/platform/I18nProvider");
const { HomeToolbar } = await jiti.import("./HomeBanner.tsx");
const { HomeView } = await jiti.import("./HomeView.tsx");
const {
  HOME_PINNED_SLOTS_KEY,
  HOME_PROJECT_LIMIT,
  arrangeHomeProjects,
  homeCatalog,
  homeProjects,
  projectPinChange,
  readHomePinnedSlots,
  reconcileHomePinnedSlots,
  rollbackPinnedSlot,
  updatePinnedSlot,
  writeHomePinnedSlots,
} = await jiti.import("./home-projects.ts");
const { listSessionFamilies } = await jiti.import("../../../packages/contracts/src/session-family.ts");
const { applySessionUiStateRequest, emptySessionUiState } = await jiti.import("../../../packages/contracts/src/session-ui-state.ts");

const time = (index) => new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString();

function row(id, index, project, extra = {}) {
  return {
    id, cwd: project, projectKey: project, projectRoot: project,
    created: time(0), modified: time(index), messageCount: 1, firstMessage: id,
    path: `${project}/${id}.jsonl`, ...extra,
  };
}

function projects(rows, state = emptySessionUiState(), running = []) {
  return homeProjects(listSessionFamilies(rows), state, new Set(running));
}

test("Home uses the latest session in each project and limits recent projects to four", () => {
  const paths = ["/alpha", "/beta", "/gamma", "/delta", "/epsilon", "/zeta"];
  const rows = paths.flatMap((path, index) => Array.from({ length: 28 }, (_, step) =>
    row(`${index}-${step}`, 30 * index + step, path),
  ));
  const { recent, pinned } = projects(rows);
  assert.equal(HOME_PROJECT_LIMIT, 4);
  assert.deepEqual(pinned, []);
  assert.deepEqual(recent.map((project) => project.key), paths.slice(2).reverse());
  assert.equal(recent[0].sessionCount, 28);
  assert.equal(recent[0].modified, time(177));
  assert.deepEqual(recent[0].sessions.map((session) => session.id), ["5-27", "5-26", "5-25", "5-24", "5-23"]);

  rows[0].modified = time(200);
  const updated = projects(rows).recent;
  assert.deepEqual(updated.map((project) => project.key), ["/alpha", "/zeta", "/epsilon", "/delta"]);
  assert.deepEqual(updated[0].sessions.map((session) => session.id), ["0-0", "0-27", "0-26", "0-25", "0-24"]);
});

test("Home groups worktrees, uses custom project names and disregards incomplete timestamps", () => {
  const state = { ...emptySessionUiState(), projectNames: { "/main": "My project" } };
  const rows = [
    row("root", 3, "/main"),
    row("worktree", 5, "/main", { cwd: "/worktrees/feature", isWorktree: true }),
    row("summary", 15, "/other", { detailsPending: true }),
    row("fork", 5, "/main", { relation: { kind: "fork", originSessionId: "root" } }),
  ];
  const [group, ...remaining] = projects(rows, state).recent;
  assert.deepEqual(remaining, []);
  assert.equal(group.name, "My project");
  assert.equal(group.root, "/main");
  assert.deepEqual(group.sessions.map((session) => session.id), ["fork", "worktree", "root"]);
});

test("Home follows the archive predicate and ranks visible rows by their own activity", () => {
  const state = emptySessionUiState();
  state.sessions.archived = { archivedAt: Date.parse(time(10)) };
  const rows = [
    row("archived", 8, "/alpha"),
    row("main", 3, "/alpha"),
    row("side", 19, "/alpha", { relation: { kind: "side", parentSessionId: "main" } }),
    row("worker", 20, "/alpha", { relation: { kind: "subagent", parentSessionId: "main" } }),
    row("regular", 5, "/beta"),
  ];
  assert.deepEqual(projects(rows, state).recent.map((project) => [project.key, project.sessions.map((session) => session.id)]), [
    ["/beta", ["regular"]], ["/alpha", ["main"]],
  ]);
  assert.equal(projects(rows, state, ["archived"]).recent[0].sessions[0].id, "archived");
  rows[0].modified = time(11);
  assert.equal(projects(rows, state).recent[0].sessions[0].id, "archived");
  assert.equal(state.sessions.archived.archivedAt, Date.parse(time(10)));
});

test("Home stays empty if the first archive-state read fails and filters archived rows after recovery", () => {
  const families = listSessionFamilies([row("archived", 4, "/alpha"), row("visible", 3, "/beta")]);
  const source = { families, runningIds: new Set(), detailsReady: true };
  assert.equal(homeCatalog({ ...source, uiState: null, failed: false }), null);
  assert.deepEqual(homeCatalog({ ...source, uiState: null, failed: true }), { pinned: [], recent: [], error: true });

  const uiState = emptySessionUiState();
  uiState.sessions.archived = { archivedAt: Date.parse(time(6)) };
  const catalog = homeCatalog({ ...source, uiState, failed: false });
  assert.deepEqual(catalog.recent.map(({ key }) => key), ["/beta"]);
});

test("Home keeps stored pins stable independent of activity and fills four slots in order", () => {
  const paths = ["/one", "/two", "/three", "/four", "/five", "/six", "/seven", "/eight", "/nine"];
  const rows = paths.map((path, index) => row(`row-${index}`, index + 1, path));
  let state = emptySessionUiState();
  let tick = 1;
  for (const key of ["/two", "/five", "/seven", "/empty"]) {
    const request = projectPinChange({ key, root: key }, true);
    state = applySessionUiStateRequest(state, request, tick++).state;
  }

  const initial = projects(rows, state);
  assert.deepEqual(initial.pinned.map((project) => project.key), ["/two", "/five", "/seven", "/empty"]);
  assert.deepEqual(initial.pinned.at(-1), {
    key: "/empty", root: "/empty", name: "empty", sessions: [], sessionCount: 0, modified: null,
  });
  assert.deepEqual(initial.recent.map((project) => project.key), ["/nine", "/eight", "/six", "/four"]);

  // Activity on a pinned project does not move it in the pinned order.
  rows[1].modified = time(99);
  assert.deepEqual(projects(rows, state).pinned.map((project) => project.key), ["/two", "/five", "/seven", "/empty"]);

  const pin = projectPinChange(initial.recent[0], true);
  assert.deepEqual(pin, { action: "pin-project", projectKey: "/nine", root: "/nine", pinned: true });
  const pinned = applySessionUiStateRequest(state, pin, tick++).state;
  const after = projects(rows, pinned);
  assert.deepEqual(after.pinned.map((project) => project.key), ["/two", "/five", "/seven", "/empty", "/nine"]);
  assert.deepEqual(after.recent.map((project) => project.key), ["/eight", "/six", "/four", "/three"]);
  const unpinned = applySessionUiStateRequest(pinned, projectPinChange(after.pinned[4], false), tick++).state;
  assert.deepEqual(projects(rows, unpinned).recent.map((project) => project.key), ["/nine", "/eight", "/six", "/four"]);
});

test("pinning a Home card fixes its exact slot index while unpinned cards keep sorting by activity", () => {
  const rows = [
    row("a", 40, "/a"),
    row("b", 30, "/b"),
    row("c", 20, "/c"),
    row("d", 10, "/d"),
    row("e", 5, "/e"),
  ];
  let state = emptySessionUiState();
  const base = projects(rows, state);
  let slots = [null, null, null, null];
  let displayed = arrangeHomeProjects(base.pinned, base.recent, slots);
  assert.deepEqual(displayed.map((p) => [p.key, p.pinned]), [
    ["/a", false], ["/b", false], ["/c", false], ["/d", false],
  ]);

  // Pin /c at slot 2.
  slots = updatePinnedSlot(displayed, slots, "/c", 2, true);
  assert.deepEqual(slots, [null, null, "/c", null]);
  state = applySessionUiStateRequest(state, projectPinChange({ key: "/c", root: "/c" }, true), 1).state;

  // /e becomes the newest project; /c stays pinned at index 2.
  rows[4].modified = time(50);
  const updated = projects(rows, state);
  displayed = arrangeHomeProjects(updated.pinned, updated.recent, slots);
  assert.deepEqual(displayed.map((p) => [p.key, p.pinned]), [
    ["/e", false], ["/a", false], ["/c", true], ["/b", false],
  ]);

  // Pin /a at slot 1 and verify /c remains at slot 2 while /a stays at slot 1.
  slots = updatePinnedSlot(displayed, slots, "/a", 1, true);
  state = applySessionUiStateRequest(state, projectPinChange({ key: "/a", root: "/a" }, true), 2).state;
  rows[3].modified = time(60); // /d jumps ahead
  const afterSecondPin = projects(rows, state);
  displayed = arrangeHomeProjects(afterSecondPin.pinned, afterSecondPin.recent, slots);
  assert.deepEqual(displayed.map((p) => [p.key, p.pinned]), [
    ["/d", false], ["/a", true], ["/c", true], ["/e", false],
  ]);

  // Unpin /c and verify it rejoins activity sorting.
  slots = updatePinnedSlot(displayed, slots, "/c", 2, false);
  state = applySessionUiStateRequest(state, projectPinChange({ key: "/c", root: "/c" }, false), 3).state;
  const afterUnpin = projects(rows, state);
  displayed = arrangeHomeProjects(afterUnpin.pinned, afterUnpin.recent, slots);
  assert.deepEqual(displayed.map((p) => [p.key, p.pinned]), [
    ["/d", false], ["/a", true], ["/e", false], ["/b", false],
  ]);
});

test("reconcile prunes sidebar unpins, locks sidebar pins and rollback restores only the failed slot", () => {
  const rows = [row("a", 4, "/a"), row("b", 3, "/b"), row("c", 2, "/c"), row("d", 1, "/d")];
  let state = emptySessionUiState();
  state = applySessionUiStateRequest(state, projectPinChange({ key: "/b", root: "/b" }, true), 1).state;
  state = applySessionUiStateRequest(state, projectPinChange({ key: "/d", root: "/d" }, true), 2).state;
  const { pinned, recent } = projects(rows, state);

  // /c was unpinned in the sidebar; /d has no saved slot yet.
  const reconciled = reconcileHomePinnedSlots([null, "/b", "/c", null], pinned, recent);
  assert.deepEqual(reconciled, ["/d", "/b", null, null]);

  // Rollback only clears/restores the target slot without clobbering concurrent pins.
  assert.deepEqual(rollbackPinnedSlot(["/d", "/b", "/c", null], "/c", 2, true), ["/d", "/b", null, null]);
  assert.deepEqual(rollbackPinnedSlot(["/d", null, "/c", null], "/b", 1, false), ["/d", "/b", "/c", null]);
  assert.deepEqual(rollbackPinnedSlot(["/d", "/a", "/c", null], "/b", 1, false), ["/d", "/a", "/c", null]);
});

test("Home pinned slots round-trip through storage and tolerate corrupted or blocked storage", () => {
  const store = new Map();
  const storage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
  };
  writeHomePinnedSlots(["/a", null, "/a", "/c", "/ignored"], storage);
  assert.equal(store.has(HOME_PINNED_SLOTS_KEY), true);
  assert.deepEqual(readHomePinnedSlots(storage), ["/a", null, null, "/c"]);

  store.set(HOME_PINNED_SLOTS_KEY, "{not json");
  assert.deepEqual(readHomePinnedSlots(storage), [null, null, null, null]);

  const blocked = {
    getItem: () => { throw new Error("blocked"); },
    setItem: () => { throw new Error("blocked"); },
  };
  assert.deepEqual(readHomePinnedSlots(blocked), [null, null, null, null]);
  assert.doesNotThrow(() => writeHomePinnedSlots(["/a", null, null, null], blocked));
});

test("Home toolbar offers search and settings without a back-to-workspace action", () => {
  const html = renderToStaticMarkup(React.createElement(I18nProvider, null,
    React.createElement(HomeToolbar, { onSearch() {}, onSettings() {}, ThemeSwitch: () => React.createElement("button", null, "Host theme") })));
  assert.match(html, /id="home-heading"/);
  assert.match(html, /Host theme/);
  assert.match(html, /aria-label="Search all sessions"/);
  assert.match(html, /Settings/);
  assert.doesNotMatch(html, /Back to workspace/);
});

test("Home renders only the recent projects section with no separate pinned section", () => {
  const families = listSessionFamilies([row("a", 1, "p1"), row("b", 2, "p2")]);
  const pin = projectPinChange({ key: "p1", root: "p1" }, true);
  const uiState = applySessionUiStateRequest(emptySessionUiState(), pin, 1).state;
  const catalog = { families, uiState, runningIds: new Set(), detailsReady: true, failed: false };
  const html = renderToStaticMarkup(React.createElement(I18nProvider, null,
    React.createElement(HomeView, {
      catalog,
      freshCwd: "/p1",
      onOpenSession: () => true,
      onNewSession: () => {},
      onPickFolder: () => {},
      searchRef: { current: null },
      onSearch: () => {},
      onPinProject: async () => true,
      onReturn: () => {},
      onAllProjects: () => {},
    }, null)));
  assert.doesNotMatch(html, /home-pinned-title|home-pinned-projects|Pinned projects/);
  assert.match(html, /id="home-recent-title"/);
  assert.match(html, /data-home-pin="p1"[^>]*aria-pressed="true"/);
  assert.match(html, /data-home-pin="p2"[^>]*aria-pressed="false"/);
});

test("same display names stay separate and hidden, archived and incomplete rows do not raise counts", () => {
  const state = emptySessionUiState();
  state.projectNames = { "/first/same": "Same", "/second/same": "Same" };
  state.sessions.archived = { archivedAt: Date.parse(time(20)) };
  const rows = [
    row("second", 8, "/second/same"),
    row("root-z", 8, "/first/same", { cwd: "/checkout-two" }),
    row("root-a", 8, "/first/same", { cwd: "/checkout-one" }),
    row("archived", 19, "/first/same"),
    row("pending", 22, "/first/same", { detailsPending: true }),
    row("empty", 22, ""),
    row("child", 24, "/first/same", { relation: { kind: "subagent", parentSessionId: "root-a" } }),
    row("side", 25, "/first/same", { relation: { kind: "side", parentSessionId: "root-a" } }),
  ];
  const result = projects(rows, state).recent;
  assert.deepEqual(result.map(({ root, name, sessionCount, modified }) => [root, name, sessionCount, modified]), [
    ["/first/same", "Same", 2, time(8)], ["/second/same", "Same", 1, time(8)],
  ]);
  assert.deepEqual(result[0].sessions.map(({ id }) => id), ["root-a", "root-z"]);
});

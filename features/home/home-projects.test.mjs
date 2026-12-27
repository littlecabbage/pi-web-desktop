import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { homeCatalog, homeProjects, homeProjectTone, projectPinChange } = await jiti.import("./home-projects.ts");
const { listSessionFamilies } = await jiti.import("../../lib/session-family.ts");
const { applySessionUiStateRequest, emptySessionUiState } = await jiti.import("../../lib/session-ui-state-shared.ts");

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

test("Home uses the latest session in each project and limits the groups and rows", () => {
  const paths = ["/alpha", "/beta", "/gamma", "/delta", "/epsilon", "/zeta"];
  const rows = paths.flatMap((path, index) => Array.from({ length: 28 }, (_, step) =>
    row(`${index}-${step}`, 30 * index + step, path),
  ));
  const { recent, pinned } = projects(rows);
  assert.deepEqual(pinned, []);
  assert.deepEqual(recent.map((project) => project.key), paths.slice(1).reverse());
  assert.equal(recent[0].sessionCount, 28);
  assert.equal(recent[0].modified, time(177));
  assert.deepEqual(recent[0].sessions.map((session) => session.id), ["5-27", "5-26", "5-25", "5-24", "5-23"]);

  rows[0].modified = time(200);
  const updated = projects(rows).recent;
  assert.deepEqual(updated.map((project) => project.key), ["/alpha", "/zeta", "/epsilon", "/delta", "/gamma"]);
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


test("Home shows all stored pins, replenishes the five recent slots and regroups on unpin", () => {
  const paths = ["/one", "/two", "/three", "/four", "/five", "/six", "/seven", "/eight", "/nine"];
  const rows = paths.map((path, index) => row(`row-${index}`, index + 1, path));
  let state = emptySessionUiState();
  for (const key of ["/two", "/five", "/seven", "/empty"]) {
    const request = projectPinChange({ key, root: key }, true);
    state = applySessionUiStateRequest(state, request, 1).state;
  }
  state.projectOrder = ["/two", "/seven", "/five", "/empty", "/nine", "/eight"];

  const initial = projects(rows, state);
  assert.deepEqual(initial.pinned.map((project) => project.key), ["/seven", "/five", "/two", "/empty"]);
  assert.deepEqual(initial.pinned.at(-1), {
    key: "/empty", root: "/empty", name: "empty", sessions: [], sessionCount: 0, modified: null,
  });
  assert.deepEqual(initial.recent.map((project) => project.key), ["/nine", "/eight", "/six", "/four", "/three"]);

  const pin = projectPinChange(initial.recent[0], true);
  assert.deepEqual(pin, { action: "pin-project", projectKey: "/nine", root: "/nine", pinned: true });
  const pinned = applySessionUiStateRequest(state, pin, 2).state;
  const after = projects(rows, pinned);
  assert.deepEqual(after.pinned.map((project) => project.key), ["/nine", "/seven", "/five", "/two", "/empty"]);
  assert.deepEqual(after.recent.map((project) => project.key), ["/eight", "/six", "/four", "/three", "/one"]);
  const unpinned = applySessionUiStateRequest(pinned, projectPinChange(after.pinned[0], false), 3).state;
  assert.deepEqual(projects(rows, unpinned), initial);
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


test("shared project prefixes still distribute realistic names across multiple tones", () => {
  const names = ["pi-web", "atlas-notes", "studio-kit", "relay-api"];
  for (const path of ["", "/work/", "/private/tmp/pi-home-qa.q09DAt/"]) {
    const keys = names.map((name) => path + name);
    const colors = keys.map(homeProjectTone);
    assert.ok(new Set(colors).size >= 3, `tones clustered for ${path}: ${colors.join(", ")}`);
    assert.deepEqual([...keys].reverse().map(homeProjectTone).reverse(), colors);
  }
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import test from "node:test";
import { createJiti } from "jiti";

registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith(".module.css")) return nextLoad(url, context);
    return {
      format: "module",
      shortCircuit: true,
      source: "export default new Proxy({}, { get: (_, key) => String(key) });",
    };
  },
});

const jiti = createJiti(import.meta.url, { jsx: { runtime: "automatic" }, tsconfigPaths: true });
const React = await jiti.import("react");
const { renderToStaticMarkup } = await jiti.import("react-dom/server");
const { I18nProvider } = await jiti.import("@web/platform/I18nProvider");
const { SessionSidebar } = await jiti.import("./SessionSidebar.tsx");
const { nearestEnabledKey, handOffDisabledKeyFocus } = await jiti.import("./sidebar-focus.ts");
const { DesktopFilesHeader, DesktopFileActions } = await jiti.import("../files/explorer/DesktopFiles.tsx");
const { FileExplorer } = await jiti.import("../files/explorer/FileExplorer.tsx");
const { buildSessionTree, getRowOffsets, getVisibleRowIndices } = await jiti.import("./session-tree.ts");

const { sameIdsOr } = await jiti.import("@web/sessions/catalog/useSessionCatalog");
const source = (await Promise.all([
  "sidebar-types.ts", "useProjectPicker.ts", "useSidebarPanels.ts", "useSidebarGroupState.ts",
  "useSidebarFeedback.ts", "useSidebarCatalog.ts", "useProjectNavigation.ts", "useProjectTree.ts",
  "useSidebarTreeFocus.ts", "useFamilyActions.ts", "useTreeReveal.ts", "useSidebarMenuActions.ts",
  "useSidebarGroupActions.ts", "useSidebarContextMenu.tsx", "useTreeBindings.ts", "SessionSidebar.tsx",
].map(name => readFile(new URL(name, import.meta.url), "utf8")))).join("\n");
const sidebarStyles = await readFile(new URL("../../workspace/sidebar/sidebar.css", import.meta.url), "utf8");

const h = React.createElement;
const noop = () => {};
const BASE = Date.parse("2026-10-01T00:00:00.000Z");

function between(startAnchor, endAnchor) {
  const start = source.indexOf(startAnchor);
  const end = source.indexOf(endAnchor, start + startAnchor.length);
  assert.notEqual(start, -1, `${startAnchor} not found`);
  assert.notEqual(end, -1, `${endAnchor} not found after ${startAnchor}`);
  return source.slice(start, end);
}

/** A sidebar callback's body: from its declaration to the next `const` of the component. */
function callbackBody(name) {
  return between(`const ${name} = `, "\n  const ");
}

function session(id, { project = "/work/alpha", modified = BASE, ...rest } = {}) {
  const time = new Date(modified).toISOString();
  return {
    path: `${project}/${id}.jsonl`,
    id,
    cwd: project,
    projectRoot: project,
    projectKey: project,
    created: time,
    modified: time,
    messageCount: 1,
    firstMessage: id,
    ...rest,
  };
}

function treeInput(overrides = {}) {
  return {
    sessions: [],
    uiState: { version: 1, revision: 0, sessions: {}, projects: {} },
    runningIds: new Set(),
    unreadIds: new Set(),
    selectedSessionId: null,
    currentProject: null,
    groupExpansion: {},
    moreShown: {},
    pinnedCollapsed: false,
    ...overrides,
  };
}

function render(props = {}) {
  return renderToStaticMarkup(h(I18nProvider, null, h(SessionSidebar, {
    selectedSessionId: null,
    onSelectSession: noop,
    ...props,
  })));
}

test("the desktop rail reserves the left sidebar for sessions while its files host mounts", () => {
  const html = render({ desktopFilesHost: null, onOpenTerminal: noop });
  assert.match(html, /id="session-sidebar-panel-sessions" role="region"/);
  assert.doesNotMatch(html, /session-sidebar-panel-files|role="separator"|role="tablist"/);
});

test("the desktop right rail shows Files, Changes, and Graph tabs with count when present", () => {
  const header = (view, count, hasGraph = true) => renderToStaticMarkup(h(I18nProvider, null,
    h(DesktopFilesHeader, { view, count, hasGraph, onChange: noop })));
  for (const view of ["files", "changes", "graph"]) {
    const html = header(view, 2);
    const toggles = [...html.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>.*?<span[^>]*>([^<]+)<\/span>/g)];
    assert.deepEqual(toggles.map((match) => match[2].toLowerCase()), ["files", "changes", "graph"]);
    assert.deepEqual(toggles.filter((match) => match[1] === "true").map((match) => match[2].toLowerCase()), [view]);
    assert.doesNotMatch(html, /aria-label="Hide file panel"/);
    assert.match(html, /data-change-count="2"[^>]*>2<\/span>/);
  }
  const files = header("files", 0);
  assert.doesNotMatch(files, /\sdisabled(?:=|\s|>)|aria-disabled="true"|data-change-count|Terminal/);
  assert.doesNotMatch(header("changes", 2, false), /Graph/);
  assert.match(header("changes", 105), /data-change-count="105"[^>]*>99\+<\/span>/);
});

test("the compact file overlay can dismiss itself when it covers the workspace toggle", () => {
  const html = renderToStaticMarkup(h(I18nProvider, null, h(DesktopFilesHeader, {
    view: "files", count: 0, hasGraph: true, onChange: noop, onOverlayClose: noop,
  })));
  assert.equal(html.match(/aria-label="Hide file panel"/g)?.length, 1);
});

test("desktop file search and the secondary menu are separate controls", () => {
  const html = renderToStaticMarkup(h(I18nProvider, null,
    h(DesktopFileActions, { searchOpen: true, onSearch: noop, onRefresh: noop, showIgnored: false, onToggleIgnored: noop })));
  const search = html.match(/<button[^>]*aria-label="Search files"[^>]*>/)?.[0] ?? "";
  const more = html.match(/<button[^>]*aria-label="More actions"[^>]*>/)?.[0] ?? "";
  const upload = html.match(/<button[^>]*aria-label="Upload to project root[^>]*>/)?.[0] ?? "";
  assert.match(upload, /aria-haspopup="menu"/);
  assert.match(search, /aria-expanded="true"/);
  assert.match(search, /aria-controls="file-search-input"/);
  assert.match(more, /aria-haspopup="menu"/);
  assert.match(more, /aria-expanded="false"/);
});

test("the desktop Git tab never falls through to the file browser during a request", () => {
  const html = renderToStaticMarkup(h(I18nProvider, null,
    h(FileExplorer, { cwd: "/work/alpha", onOpenFile: noop, changesCollapsed: false, gitTab: true })));
  assert.match(html, /role="status"/);
  assert.equal(html.split("Loading files").length - 1, 1);
});

test("scrolling keeps the focused session and the viewport mounted without expanding the whole tree", () => {
  const sessions = Array.from({ length: 2000 }, (_, index) => session(`s${index}`, { modified: BASE - index * 60_000 }));
  const { rows } = buildSessionTree(treeInput({ sessions, currentProject: { key: "/work/alpha", root: "/work/alpha" }, moreShown: { "/work/alpha": 5000 } }));
  const offsets = getRowOffsets(rows, "desktop");
  const lastSessionIndex = rows.findLastIndex((row) => row.kind === "session");
  for (const [scrollTop, focusedIndex] of [[0, lastSessionIndex], [30000, 1]]) {
    const indices = getVisibleRowIndices(offsets, scrollTop, 335, 240, [focusedIndex]);
    for (let index = 0; index < rows.length; index++) {
      const intersects = offsets[index + 1] > scrollTop && offsets[index] < scrollTop + 335;
      if (intersects) assert.ok(indices.includes(index), `row ${index} in the viewport is mounted`);
    }
    assert.ok(indices.includes(focusedIndex), "an inline rename survives scrolling");
    assert.ok(indices.length < 60, "only a window of the tree is mounted");
    assert.equal(new Set(indices).size, indices.length);
    assert.deepEqual(indices, [...indices].sort((a, b) => a - b));
  }
});

test("subagents fold into their main session row, which carries their running, unread and selected state", () => {
  const child = session("child", { relation: { kind: "subagent", parentSessionId: "main", profile: "explore", description: "", status: "running" } });
  const { rows } = buildSessionTree(treeInput({
    sessions: [session("main"), child],
    runningIds: new Set(["child"]),
    unreadIds: new Set(["child"]),
    selectedSessionId: "child",
    currentProject: { key: "/work/alpha", root: "/work/alpha" },
  }));
  const sessionRows = rows.filter((row) => row.kind === "session");
  assert.deepEqual(sessionRows.map((row) => row.family.root.id), ["main"]);
  assert.deepEqual(sessionRows[0].status, { running: true, awaiting: false, unread: true, selected: true, transient: false });
});

test("a deleted family's stored drafts go with it, only once the server deleted it", async () => {
  const { deleteSessionFamily } = await jiti.import("./sidebar-actions.ts");
  const { clearDraft, getDraft, setDraft } = await jiti.import("@web/storage/draft-store");
  const ids = ["main", "side", "worker", "other"];
  for (const ok of [true, false]) {
    for (const id of ids) setDraft(id, { value: `draft of ${id}`, images: [] });
    const deleted = [];
    await deleteSessionFamily(
      { root: session("main"), subagents: [session("side"), session("worker")] },
      async () => ({ ok }),
      (id) => deleted.push(id),
    );
    const cleared = ids.filter((id) => getDraft(id) === null);
    ids.forEach(clearDraft);
    assert.deepEqual(cleared, ok ? ["main", "side", "worker"] : []);
    assert.deepEqual(deleted, ["main"]);
  }
  // The row's Delete goes through it.
  assert.match(callbackBody("performDelete"), /await deleteSessionFamily\(family, fetch, onSessionDeleted\);/);
  // A project's Delete all sessions clears what the server says it deleted.
  assert.match(callbackBody("deleteFamilyIds"), /for \(const id of outcome\.deleted\) \{\s*clearDraft\(id\);/);
});

test("only Shift skips the session deletion confirmation", () => {
  assert.match(
    callbackBody("requestDelete"),
    /if \(shiftKey\) \{\s*void performDelete\(family\);\s*\} else \{[\s\S]*?setConfirmDeleteRootId\(family\.root\.id\);/,
  );
});

test("archive animations match the sidebar motion timer", async () => {
  const { SIDEBAR_MOTION_MS } = await jiti.import("@web/workspace/sidebar/useSidebarMotion.ts");
  for (const selector of [".sidebar-archive-view.is-entering", ".sidebar-archive-view.is-leaving"]) {
    assert.match(sidebarRule(selector), new RegExp(`animation: [\\w-]+ ${SIDEBAR_MOTION_MS}ms `), selector);
  }
});

test("the session tree starts interactive with the archive closed", () => {
  const html = render({ desktopFilesHost: null });
  assert.doesNotMatch(html, / inert[ =>]|sidebar-archive-view/);
  assert.match(html, /<div class="sidebar-sessions-views"><div class="sidebar-sessions-view">/);
});

function sidebarRule(selector) {
  const start = sidebarStyles.indexOf(`\n${selector} {`);
  assert.notEqual(start, -1, `${selector} not found`);
  return sidebarStyles.slice(sidebarStyles.indexOf("{", start) + 1, sidebarStyles.indexOf("}", start));
}

test("a key disabled under the focus hands it to the nearest key still enabled, the next one first", () => {
  const keys = ["terminal", "files", "changes", "search"].map((name) => ({ name, tagName: "BUTTON", disabled: false }));
  keys.forEach((key, index) => {
    key.previousElementSibling = keys[index - 1] ?? null;
    key.nextElementSibling = keys[index + 1] ?? null;
  });
  keys[2].disabled = true;
  assert.equal(nearestEnabledKey(keys[2]).name, "search");
  keys[3].disabled = true;
  assert.equal(nearestEnabledKey(keys[2]).name, "files", "the file search disabled too: the one before");
  keys[1].disabled = true;
  keys[0].disabled = true;
  assert.equal(nearestEnabledKey(keys[2]), null, "none left: the caller falls back to the toolbar row's search");
  // Only buttons count.
  keys[3].disabled = false;
  keys[3].tagName = "DIV";
  assert.equal(nearestEnabledKey(keys[2]), null);
});

test("a key just disabled hands its focus on while the focus is still on it, or fell to the page, and never takes the user's", () => {
  const focused = [];
  const key = (name) => ({ name, tagName: "BUTTON", disabled: false, focus: (options) => focused.push([name, options]) });
  const keys = ["ignored", "changes", "search"].map(key);
  keys.forEach((item, index) => {
    item.previousElementSibling = keys[index - 1] ?? null;
    item.nextElementSibling = keys[index + 1] ?? null;
  });
  const [, changes] = keys;
  const fallback = key("toolbar search");
  const body = { name: "body" };
  changes.disabled = true;

  // Current Chromium: the disabled key keeps the focus until the next
  // rendering update, after the layout effect. That counts as lost.
  assert.equal(handOffDisabledKeyFocus({ activeElement: changes, body }, changes, fallback), true);
  assert.deepEqual(focused.splice(0), [["search", { preventScroll: true }]]);
  // A browser that blurred it at once: the focus fell to the page (or nowhere).
  assert.equal(handOffDisabledKeyFocus({ activeElement: body, body }, changes, fallback), true);
  assert.equal(handOffDisabledKeyFocus({ activeElement: null, body }, changes, fallback), true);
  assert.deepEqual(focused.splice(0).map(([name]) => name), ["search", "search"]);
  // Focus the user put elsewhere stays.
  const elsewhere = { name: "a session row" };
  assert.equal(handOffDisabledKeyFocus({ activeElement: elsewhere, body }, changes, fallback), false);
  assert.deepEqual(focused, []);
  // No key left enabled: the fallback, still on the key or from the page.
  keys.forEach((item) => { item.disabled = true; });
  assert.equal(handOffDisabledKeyFocus({ activeElement: changes, body }, changes, fallback), true);
  assert.equal(handOffDisabledKeyFocus({ activeElement: body, body }, changes, fallback), true);
  assert.deepEqual(focused.splice(0).map(([name]) => name), ["toolbar search", "toolbar search"]);
  // Nothing to hand it to: nothing moves.
  assert.equal(handOffDisabledKeyFocus({ activeElement: changes, body }, changes, null), false);
  assert.deepEqual(focused, []);
});

test("legacy file preferences cannot hide sessions on desktop or override the saved mobile tab", () => {
  const previous = globalThis.window;
  const saved = new Map([
    ["pi-web:sidebar-files-placement", "below"],
    ["pi-web:sidebar-files-height", "260"],
    ["pi-web-desktop:sidebar-files-collapsed", "true"],
    ["pi-web-desktop:sidebar-list-mode", "recent"],
    ["pi-web-desktop:sidebar-tab", "files"],
  ]);
  const storage = {
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
    removeItem: (key) => saved.delete(key),
  };
  globalThis.window = { localStorage: storage, sessionStorage: storage };
  try {
    const desktop = render({ desktopFilesHost: null });
    assert.match(desktop, /id="session-sidebar-panel-sessions" role="region" aria-label="Sessions" class=/);
    assert.match(desktop, /aria-pressed="true" aria-label="Sort by date"/);
    assert.doesNotMatch(desktop, /role="separator"|role="tab"|session-sidebar-panel-files/);

    const drawer = render({ selectedCwd: "/work/alpha" });
    assert.match(drawer, /id="session-sidebar-tab-files" aria-selected="true" aria-controls="session-sidebar-panel-files"/);
    assert.match(drawer, /id="session-sidebar-panel-sessions"[^>]* hidden=""/);
    assert.match(drawer, /id="session-sidebar-panel-files" role="tabpanel" aria-labelledby="session-sidebar-tab-files" class=/);
    assert.match(drawer, /aria-controls="file-search-input"/);
    assert.equal(saved.get("pi-web-desktop:sidebar-tab"), "files");
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});

test("the running poll keeps the same Set while the running ids stay the same", () => {
  const previous = new Set(["a", "b"]);
  assert.equal(sameIdsOr(previous, ["b", "a"]), previous);
  assert.equal(sameIdsOr(previous, ["a", "b", "b"]), previous);
  assert.deepEqual([...sameIdsOr(previous, ["a"])], ["a"]);
  assert.deepEqual([...sameIdsOr(previous, ["a", "c"])], ["a", "c"]);
  const empty = new Set();
  assert.equal(sameIdsOr(empty, []), empty);
});

test("a read or a mark in another tab reaches this one: the storage handler adopts that tab's write", async () => {
  const { applyUnreadMarksStorageEvent } = await jiti.import("../../sessions/catalog/unread-markers.ts");
  const updaters = [];
  const onStorage = (event) => applyUnreadMarksStorageEvent(event, (updater) => updaters.push(updater));
  const marks = (entries) => new Map(entries);

  // Another key's write never touches the unread markers.
  onStorage({ key: "pi-web:terminal-theme", newValue: '{"a":1}' });
  assert.equal(updaters.length, 0);

  // The other tab read the session: the key (or all of storage) went away.
  onStorage({ key: "pi-web:unread-session-ids", newValue: null });
  assert.deepEqual([...updaters.pop()(marks([["a", 1], ["b", 2]]))], []);

  // The other tab wrote a newer set; it replaces this tab's, stale markers and all.
  onStorage({ key: "pi-web:unread-session-ids", newValue: '{"a":1,"b":2,"c":3}' });
  assert.deepEqual([...updaters.pop()(marks([["a", 1], ["d", 4]]))], [["a", 1], ["b", 2], ["c", 3]]);

  // The same markers keep the same Map: no re-render, so no echo of the write back.
  onStorage({ key: "pi-web:unread-session-ids", newValue: '{"a":1}' });
  const unchanged = marks([["a", 1]]);
  assert.equal(updaters.pop()(unchanged), unchanged);
  // A marker's time is part of it: a later mark of the same session is adopted.
  onStorage({ key: "pi-web:unread-session-ids", newValue: '{"a":5}' });
  assert.deepEqual([...updaters.pop()(unchanged)], [["a", 5]]);

  // A malformed write means no markers, not a crash.
  onStorage({ key: "pi-web:unread-session-ids", newValue: "{not json" });
  assert.deepEqual([...updaters.pop()(marks([["a", 1]]))], []);

  // The listener is registered for the storage event and taken off again.
  assert.match(source, /window\.addEventListener\("storage", onStorage\);/);
  assert.match(source, /window\.removeEventListener\("storage", onStorage\);/);
});

test("the favicon counts sessions that finished while the tab was hidden (#1484)", () => {
  // The rows exclude the selected session ("already looking"), which is false
  // while hidden: the badge takes those ids as a separate prop instead.
  assert.match(source, /hiddenFinishedSessionIds\?: Set<string>;/);
  assert.match(source, /countFaviconUnread\(unreadSessionIds, hiddenFinishedSessionIds\)/);
  assert.match(
    source,
    /\}, \[awaitingInputSessionIds, unreadSessionIds, hiddenFinishedSessionIds\]\);/,
  );
});

test("every way of opening a session reveals its row through one effect keyed on the selected id (#1595)", () => {
  const effect = between("const mainTreeShown = ", "\n  // Fork (the row menu's F)");
  // The tree is on the page: its tab (or no tabs), no archive view and no search results over it.
  assert.match(effect, /sidebarTab === "sessions"\s+&& !archiveView\s+&& !\(sessionSearchOpen && sessionSearchQuery\.trim\(\) !== ""\)/);
  // A new selection is noted once, and revealed once when the tree can show it.
  assert.match(effect, /if \(selectedSessionId !== openRevealSessionIdRef\.current\) \{/);
  assert.match(effect, /if \(!sessionId \|\| loading \|\| !uiStateLoaded \|\| !mainTreeShown\) return;\n    openRevealRef\.current = null;/);
  assert.match(effect, /locateSessionRow\(\{/);
  // It scrolls only as far as needed and moves focus only where a fork allows it.
  assert.match(effect, /block: "nearest",/);
  assert.match(effect, /focus\?\.sessionId === sessionId \? \{ takeFocusFrom: focus\.takeFocusFrom \} : \{\}/);
  // A fold over the row is opened as the user's own choice would be.
  assert.match(effect, /savePinnedCollapsed\(false\);/);
  assert.match(effect, /saveGroupChoices\(next, \[location\.projectKey\]\);/);

  // The fork has no reveal of its own any more: it hands its focus rule to the effect.
  const fork = callbackBody("openForked");
  assert.doesNotMatch(fork, /setTreeReveal/);
  assert.doesNotMatch(fork, /saveGroupChoices/);
  assert.match(fork, /openRevealFocusRef\.current = \{\s+sessionId: forked\.id,/);
  // Only the open session's effect and a moved group ask the main tree for a row.
  assert.equal(source.match(/\bsetTreeReveal\(\{/g)?.length, 2);
});

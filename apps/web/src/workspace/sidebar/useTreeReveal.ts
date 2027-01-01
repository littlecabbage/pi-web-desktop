import { forkFailureMessage } from "@web/sessions/commands/fork-error";
import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import { useEffect, useCallback, useRef } from "react";
import type { SessionInfo } from "@pi-web-desktop/session-content/types";
import { locateSessionRow } from "@web/workspace/sidebar/session-tree";
import { savePinnedCollapsed, saveRecentCollapsed } from "@web/workspace/sidebar/sidebar-prefs";
import { splitBeforeForkSuffix } from "@pi-web-desktop/session-content/session-fork-name";
import { sessionRowTitle } from "@pi-web-desktop/session-content/session-title";
import { errorMessage } from "@pi-web-desktop/contracts/errors";
import type { Props, SessionRow } from "./sidebar-types";
import { TOAST_TITLE_MAX, shortTitle } from "./sidebar-limits";
import type { useProjectPicker } from "./useProjectPicker";
import type { useSidebarPanels } from "./useSidebarPanels";
import type { useSidebarGroupState } from "./useSidebarGroupState";
import type { useSidebarFeedback } from "./useSidebarFeedback";
import type { useSidebarCatalog } from "./useSidebarCatalog";
import type { useProjectNavigation } from "./useProjectNavigation";
import type { useProjectTree } from "./useProjectTree";
import type { useSidebarTreeFocus } from "./useSidebarTreeFocus";

export function useTreeReveal({
  props, projectPicker, sidebarPanels, groupState, feedback, catalog, projectNavigation, projectTree,
  treeFocus,
}: {
  props: Props;
  projectPicker: ReturnType<typeof useProjectPicker>;
  sidebarPanels: ReturnType<typeof useSidebarPanels>;
  groupState: ReturnType<typeof useSidebarGroupState>;
  feedback: ReturnType<typeof useSidebarFeedback>;
  catalog: ReturnType<typeof useSidebarCatalog>;
  projectNavigation: ReturnType<typeof useProjectNavigation>;
  projectTree: ReturnType<typeof useProjectTree>;
  treeFocus: ReturnType<typeof useSidebarTreeFocus>;
}) {
  const { selectedSessionId } = props;
  const { t } = projectPicker;
  const { sessionSearchOpen, sessionSearchQuery, sidebarTab, sessionsPanelRef, panelScrollTopsRef } = sidebarPanels;
  const {
    groupExpansion, pinnedCollapsed, setPinnedCollapsed, listMode, recentCollapsed, setRecentCollapsed,
    archiveView, setArchiveView,
  } = groupState;
  const { setTreeReveal, treeRevealIdRef, selectedSessionIdRef, showToast } = feedback;
  const {
    setUnreadMarks, uiState, uiStateLoaded, allSessions, setAllSessions, loading, runningSessionIds,
    loadSessions, serverClockRef,
  } = catalog;
  const { handleSelectSessionFromList } = projectNavigation;
  const { shownGroupExpansion, recentList } = projectTree;
  const { saveGroupChoices, archiveCloseFocusRef } = treeFocus;

  // The session open in the chat has its row in view, however it was opened
  // (#1595): a row click, a search pick, a fork, a reload or a link
  // (`?session=`), a notification, the agent switcher. One effect, keyed on
  // the selected id, so a new way to open a session needs nothing here. A new
  // selection waits for the list, the ui state and the browser's folds (React
  // may apply the mount effect's restore after the list has rendered: read
  // before it, a folded group looks open and its fold comes back over the
  // revealed row), and for the main tree to be on the page (not the files
  // tab, the archive view or search results over it). Then, once, it opens
  // the fold over the row as the user's own choice would (the pinned
  // section, or a group folded on purpose) and asks the tree for the row
  // (locateSessionRow()); the tree's reveal waits for the row and lets go of
  // it if it does not turn up. The tree scrolls only when the row is not
  // wholly in view ("nearest": a row cut by an edge moves just far enough).
  // Focus stays put, except where a fork says it may move. Nothing else
  // scrolls the tree: a run, the running poll, a list reload or another
  // tab's change reach the effect only while a selection still waits.
  const mainTreeShown = sidebarTab === "sessions"
    && !archiveView
    && !(sessionSearchOpen && sessionSearchQuery.trim() !== "");
  // The selection still to reveal, and the last one seen.
  const openRevealRef = useRef<string | null>(null);
  const openRevealSessionIdRef = useRef<string | null>(null);
  // A fork's focus rule for its copy's row (openForked), used by the reveal of that session only.
  const openRevealFocusRef = useRef<{ sessionId: string; takeFocusFrom: (active: Element) => boolean } | null>(null);
  useEffect(() => {
    if (selectedSessionId !== openRevealSessionIdRef.current) {
      openRevealSessionIdRef.current = selectedSessionId;
      openRevealRef.current = selectedSessionId;
    }
    const sessionId = openRevealRef.current;
    // What the tree waits for before it shows rows (treeLoading below), the folds, the tree on the page.
    if (!sessionId || loading || !uiStateLoaded || !mainTreeShown) return;
    openRevealRef.current = null;
    const focus = openRevealFocusRef.current;
    openRevealFocusRef.current = null;
    const location = locateSessionRow({
      sessions: allSessions,
      uiState,
      runningIds: runningSessionIds,
      groupExpansion: shownGroupExpansion,
      pinnedCollapsed,
      listMode,
      recent: recentList,
    }, sessionId);
    if (!location) return;
    if (location.unfoldPinned) {
      setPinnedCollapsed(false);
      savePinnedCollapsed(false);
    }
    const unfoldRecent = location.unfoldRecent;
    if (unfoldRecent) {
      const next = recentCollapsed.filter((section) => section !== unfoldRecent);
      setRecentCollapsed(next);
      saveRecentCollapsed(next);
    }
    if (location.unfoldGroup) {
      const next = { ...groupExpansion };
      // Re-inserted, so the choice counts as the newest one kept.
      delete next[location.projectKey];
      next[location.projectKey] = true;
      saveGroupChoices(next, [location.projectKey]);
    }
    treeRevealIdRef.current += 1;
    setTreeReveal({
      id: treeRevealIdRef.current,
      at: Date.now(),
      rowKey: location.rowKey,
      block: "nearest",
      ...(focus?.sessionId === sessionId ? { takeFocusFrom: focus.takeFocusFrom } : {}),
    });
  }, [selectedSessionId, allSessions, uiState, runningSessionIds, shownGroupExpansion, groupExpansion, pinnedCollapsed, listMode, recentList, recentCollapsed, loading, uiStateLoaded, mainTreeShown, saveGroupChoices, setPinnedCollapsed, setRecentCollapsed, setTreeReveal, treeRevealIdRef]);

  // Fork (the row menu's F): the server copies the family's current branch
  // into a new session beside it (POST /api/sessions/[id]/fork) and leaves
  // the source as it is, running or not. The copy opens where its row is: the
  // archive view closes (the copy has no pin or archive flag), and the open
  // session's reveal above brings its row into view (opening its group if the
  // user collapsed it); the row takes focus when it is still on the source's
  // row (or fell to the page). Called after a request and from a toast, so
  // always through openForkedRef: the newest state and AppShell's newest
  // selection handler, never a click-time closure. `fromRowKey` is the row
  // whose Fork this answers: focus may move from it, and a phone's drawer
  // stays open, since the copy looks just like its source and only the
  // sidebar (its row, the toast) tells them apart. null is the toast's Open,
  // which opens the copy as a row click does.
  const openForked = (forked: SessionInfo, fromRowKey: string | null) => {
    archiveCloseFocusRef.current = null;
    if (archiveView) {
      // The main tree's saved position would be put back over the reveal.
      const main = sessionsPanelRef.current?.querySelector(".sidebar-sessions-view .session-tree-scroll");
      if (main) panelScrollTopsRef.current.delete(main);
      setArchiveView(false);
    }
    const fromRow = fromRowKey ? `[data-row-key="${CSS.escape(fromRowKey)}"]` : null;
    openRevealFocusRef.current = {
      sessionId: forked.id,
      takeFocusFrom: (active) => (fromRow !== null && active.closest(fromRow) !== null) || active === archiveCloseFocusRef.current,
    };
    handleSelectSessionFromList(forked, undefined, undefined, { keepSidebarOpen: fromRowKey !== null });
    // The route invalidated the list: the next load has the copy.
    void loadSessions();
  };
  const openForkedRef = useRef(openForked);
  openForkedRef.current = openForked;

  // One fork per session at a time: F again on a session whose fork is under
  // way does nothing; another session's Fork goes ahead.
  const forkingIdsRef = useRef(new Set<string>());
  const forkFamily = useCallback(async (row: SessionRow) => {
    const source = row.family.root;
    if (source.transient || forkingIdsRef.current.has(source.id)) return;
    forkingIdsRef.current.add(source.id);
    const selectedAtClick = selectedSessionIdRef.current;
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(source.id)}/fork`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await res.json().catch(() => ({})) as { session?: SessionInfo; code?: string; error?: string };
      if (!res.ok || !data.session) {
        const { key, params } = forkFailureMessage(data.code, data.error ?? `HTTP ${res.status}`);
        showToast(t(key, params));
        // Deleted elsewhere (the pi CLI, another window): its row goes.
        if (data.code === "not_found") void loadSessions();
        return;
      }
      const forked = data.session;
      // The copy's name ends in the suffix that tells it from its source: the
      // toast's ellipsis cuts the name before it, never the suffix. A copy
      // left unnamed (its source had no title) is cut as other toasts are.
      const title = sessionRowTitle(forked);
      const { head: message, tail } = splitBeforeForkSuffix(t("sidebar.forkedToast", { title }), title)
        ?? { head: t("sidebar.forkedToast", { title: shortTitle(title, TOAST_TITLE_MAX) }), tail: undefined };
      if (selectedSessionIdRef.current !== selectedAtClick) {
        // Another session was opened meanwhile: the user stays there. The
        // copy waits in its group, unread (so it shows beyond the group's
        // limit), and the toast offers to open it.
        setAllSessions((current) => (current.some((session) => session.id === forked.id) ? current : [forked, ...current]));
        const forkMarkedAt = serverClockRef.current!.toServer();
        setUnreadMarks((prev) => new Map(prev).set(forked.id, forkMarkedAt));
        void loadSessions();
        showToast(message, [{ id: "open", label: t("sidebar.open"), onClick: () => openForkedRef.current(forked, null) }], tail);
        return;
      }
      openForkedRef.current(forked, row.key);
      showToast(message, [], tail);
    } catch (error) {
      showToast(t("sidebar.forkFailed", { error: errorMessage(error) }));
    } finally {
      forkingIdsRef.current.delete(source.id);
    }
  }, [loadSessions, showToast, t, serverClockRef, setAllSessions, selectedSessionIdRef, setUnreadMarks]);

  return { forkFamily, openRevealRef };
}

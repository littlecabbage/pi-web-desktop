import {
  useEffect,
  useLayoutEffect,
  useCallback,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type UIEvent as ReactUIEvent,
} from "react";
import { forgetKeptOpenGroups, forgetShownMoreOfFolded, PROJECT_SHOW_MORE_STEP } from "@web/workspace/sidebar/session-tree";
import { saveArchiveCollapsed, saveGroupExpansion, saveSidebarTab, type SidebarTab } from "@web/workspace/sidebar/sidebar-prefs";
import { MAX_SESSION_UI_IDS_PER_REQUEST, type ProjectMovePosition, type SessionUiStateRequest } from "@pi-web-desktop/contracts/session-ui-state";
import type { Props } from "./sidebar-types";
import { focusIfHidden } from "./sidebar-focus";
import type { useProjectPicker } from "./useProjectPicker";
import type { useSidebarPanels } from "./useSidebarPanels";
import type { useSidebarGroupState } from "./useSidebarGroupState";
import type { useSidebarFeedback } from "./useSidebarFeedback";
import type { useSidebarCatalog } from "./useSidebarCatalog";
import type { useProjectNavigation } from "./useProjectNavigation";
import type { useProjectTree } from "./useProjectTree";

export function useSidebarTreeFocus({
  props, projectPicker, sidebarPanels, groupState, feedback, catalog, projectNavigation, projectTree,
}: {
  props: Props;
  projectPicker: ReturnType<typeof useProjectPicker>;
  sidebarPanels: ReturnType<typeof useSidebarPanels>;
  groupState: ReturnType<typeof useSidebarGroupState>;
  feedback: ReturnType<typeof useSidebarFeedback>;
  catalog: ReturnType<typeof useSidebarCatalog>;
  projectNavigation: ReturnType<typeof useProjectNavigation>;
  projectTree: ReturnType<typeof useProjectTree>;
}) {
  const { desktopFilesHost } = props;
  const { t } = projectPicker;
  const {
    setSessionSearchOpen, sessionTabs, explorerVisible, setSidebarTab, sidebarTab, searchFocus, sessionsTabRef,
    filesTabRef, sessionsPanelRef, filesPanelRef, panelScrollTopsRef,
  } = sidebarPanels;
  const {
    setGroupExpansion, setKeptOpenGroups, projectLimit, setProjectLimit, setMoreShown, archiveCollapsed,
    setArchiveCollapsed, archiveView, setArchiveView,
  } = groupState;
  const {
    setMenu, setTreeReveal, treeRevealIdRef, setArchiveReveal, showToast, uiWriteFailures, setUiWriteFailures,
    shownUiWriteFailuresRef,
  } = feedback;
  const { uiStateError, applyUiStateRequest, searchButtonRef } = catalog;
  const { openSessionSearchRef } = projectNavigation;
  const { model, projectByKey } = projectTree;

  // An explicit choice for the groups `keys` (null: every group): saved, and
  // it replaces what the page kept open for them.
  // A group it folds also drops its "show more" window: opened again, it
  // shows its first rows only.
  const saveGroupChoices = useCallback((next: Readonly<Record<string, boolean>>, keys: readonly string[] | null) => {
    setGroupExpansion(next);
    saveGroupExpansion(next);
    setKeptOpenGroups((kept) => forgetKeptOpenGroups(kept, keys));
    setMoreShown((shown) => forgetShownMoreOfFolded(shown, next, keys));
  }, [setGroupExpansion, setKeptOpenGroups, setMoreShown]);

  // The desktop sidebar has no tabs, so its search button is the focus fallback.
  const selectedTabButton = useCallback(
    () => (sessionsPanelRef.current?.hidden ? filesTabRef : sessionsTabRef).current ?? searchButtonRef.current,
    [filesTabRef, searchButtonRef, sessionsPanelRef, sessionsTabRef],
  );

  // A family's row where the tree shows it now (pinned, in its group, in the
  // recent list, or in the open archive view), else the selected tab.
  const familyRowButton = useCallback((rootId: string): HTMLElement | null => {
    const panel = sessionsPanelRef.current;
    for (const context of ["pinned", "group", "recent", "archive"]) {
      const key = CSS.escape(`session:${context}:${rootId}`);
      const button = panel?.querySelector<HTMLElement>(`[data-row-key="${key}"] .session-tree-main`);
      if (button && button.getClientRects().length > 0) return button;
    }
    return selectedTabButton();
  }, [selectedTabButton, sessionsPanelRef]);

  // A project's group header (its toggle), else the selected tab.
  const groupHeaderButton = useCallback((projectKey: string): HTMLElement | null => {
    const key = CSS.escape(`group:${projectKey}`);
    const button = sessionsPanelRef.current?.querySelector<HTMLElement>(`[data-row-key="${key}"] .session-tree-group-toggle`);
    return button && button.getClientRects().length > 0 ? button : selectedTabButton();
  }, [selectedTabButton, sessionsPanelRef]);

  // Pin and archive changes apply at once and are saved in the background; a
  // refused save rolls back (useSessionUiState) and says why in a toast.
  const applyUiState = useCallback(async (request: SessionUiStateRequest) => {
    const ok = await applyUiStateRequest(request);
    if (!ok) setUiWriteFailures((count) => count + 1);
    return ok;
  }, [applyUiStateRequest, setUiWriteFailures]);
  useEffect(() => {
    if (uiWriteFailures === shownUiWriteFailuresRef.current) return;
    shownUiWriteFailuresRef.current = uiWriteFailures;
    showToast(t("sidebar.uiStateFailed", { error: uiStateError ?? "" }));
  }, [uiWriteFailures, uiStateError, showToast, t, shownUiWriteFailuresRef]);

  // A drop, or Move up/down: the project goes next to another of its band.
  // Its band's projects without a place are saved first, top to bottom, so
  // it lands where the user saw it; past one request's worth (a full list, a
  // move before the first save), the bottom ones, which land where they
  // show. The moved group is then scrolled into view (a drop past a tall
  // group, a keyboard move); kept mounted until then, it is still there for
  // the menu to give focus back to.
  const moveProject = useCallback((projectKey: string, anchorKey: string, position: ProjectMovePosition) => {
    const project = projectByKey.get(projectKey);
    const anchor = projectByKey.get(anchorKey);
    // Pinned or unpinned in another window meanwhile: a move never crosses bands.
    if (!project || !anchor || project === anchor || project.pinned !== anchor.pinned) return;
    // Moving down past the page edge, or dropping after an out-of-page
    // selection, must keep the moved header visible for the reveal below.
    const anchorIndex = model.projects.indexOf(anchor);
    if (anchorIndex >= projectLimit || !model.rows.some((row) => row.kind === "group" && row.project.key === anchorKey)) {
      setProjectLimit((limit) => Math.max(limit + PROJECT_SHOW_MORE_STEP, anchorIndex + 2));
    }
    const add = model.unorderedKeysByBand[project.pinned ? "pinned" : "other"].slice(-MAX_SESSION_UI_IDS_PER_REQUEST);
    void applyUiState({ action: "move-project", projectKey, anchorKey, position, add });
    treeRevealIdRef.current += 1;
    setTreeReveal({ id: treeRevealIdRef.current, at: Date.now(), rowKey: `group:${projectKey}` });
  }, [applyUiState, model, projectByKey, projectLimit, setProjectLimit, setTreeReveal, treeRevealIdRef]);

  // Desktop actions must leave the saved mobile tab unchanged.
  const switchTab = useCallback((tab: SidebarTab) => {
    if (!sessionTabs) return;
    setSidebarTab(tab);
    saveSidebarTab(tab);
  }, [sessionTabs, setSidebarTab]);
  openSessionSearchRef.current = () => {
    switchTab("sessions");
    setSessionSearchOpen(true);
    searchFocus.requestFocus();
  };

  // Browsers can drop scroll offsets when a tab or the archive hides a panel.
  const rememberScroll = useCallback((event: ReactUIEvent<HTMLDivElement>) => {
    const target = event.target;
    if (target instanceof Element) panelScrollTopsRef.current.set(target, target.scrollTop);
  }, [panelScrollTopsRef]);
  useLayoutEffect(() => {
    for (const panel of [sessionsPanelRef.current, filesPanelRef.current]) {
      if (!panel || panel.hidden || (panel === filesPanelRef.current && !explorerVisible)) continue;
      for (const element of panel.querySelectorAll<HTMLElement>(".session-tree-scroll, .sidebar-files-scroll")) {
        const saved = panelScrollTopsRef.current.get(element);
        if (saved !== undefined && element.scrollTop !== saved) element.scrollTop = saved;
      }
    }
  }, [sidebarTab, archiveView, desktopFilesHost, explorerVisible, filesPanelRef, panelScrollTopsRef, sessionsPanelRef]);

  // With `projectKey` (a group menu's "View archived") that project's header
  // goes to the top of the archive, unfolded if it was; the other projects
  // stay as they were.
  const openArchiveView = useCallback((projectKey?: string) => {
    setMenu(null);
    setArchiveView(true);
    // Search results would cover it.
    setSessionSearchOpen(false);
    switchTab("sessions");
    if (projectKey === undefined) return;
    if (archiveCollapsed.includes(projectKey)) {
      const next = archiveCollapsed.filter((key) => key !== projectKey);
      setArchiveCollapsed(next);
      saveArchiveCollapsed(next);
    }
    treeRevealIdRef.current += 1;
    setArchiveReveal({ id: treeRevealIdRef.current, at: Date.now(), rowKey: `archive:${projectKey}`, block: "start" });
  }, [archiveCollapsed, setArchiveView, switchTab, setArchiveCollapsed, setArchiveReveal, setMenu, setSessionSearchOpen, treeRevealIdRef]);

  // Opening the archive hides the tree that held focus (the footer link, a
  // menu's opener, the toast's View) and Back removes the archive's own
  // controls; while the view slides in or away, what it covers or what
  // leaves is inert first (focusIfHidden counts both). Focus that went with
  // them moves to the archive's Back button, then back to the footer link,
  // or to the tab when that row is not shown.
  const archiveBackRef = useRef<HTMLButtonElement>(null);
  const previousArchiveViewRef = useRef(archiveView);
  // Where closing the archive put focus: a fork opened from the archive
  // reveals its row and may take focus from there.
  const archiveCloseFocusRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (previousArchiveViewRef.current === archiveView) return;
    previousArchiveViewRef.current = archiveView;
    if (archiveView) {
      focusIfHidden(archiveBackRef.current);
      return;
    }
    const footer = sessionsPanelRef.current?.querySelector<HTMLElement>('[data-row-key="footer-archived"] button');
    const target = footer && footer.getClientRects().length > 0 ? footer : selectedTabButton();
    focusIfHidden(target);
    if (target && document.activeElement === target) archiveCloseFocusRef.current = target;
  }, [archiveView, selectedTabButton, sessionsPanelRef]);

  // Crossing the phone breakpoint can unmount a focused tab or hide its panel.
  const sidebarFocusRef = useRef<Element | null>(null);
  const previousTabsRef = useRef(sessionTabs);
  useLayoutEffect(() => {
    if (previousTabsRef.current === sessionTabs) return;
    previousTabsRef.current = sessionTabs;
    const last = sidebarFocusRef.current;
    if (last && (!last.isConnected || last.getClientRects().length === 0)) focusIfHidden(selectedTabButton());
  }, [sessionTabs, selectedTabButton]);

  const handleTabKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const next: SidebarTab = event.key === "Home" ? "sessions"
      : event.key === "End" ? "files"
      : sidebarTab === "sessions" ? "files" : "sessions";
    switchTab(next);
    (next === "sessions" ? sessionsTabRef : filesTabRef).current?.focus();
  };

  return {
    familyRowButton, groupHeaderButton, applyUiState, openArchiveView, saveGroupChoices, archiveCloseFocusRef,
    selectedTabButton, archiveBackRef, switchTab, moveProject, sidebarFocusRef, rememberScroll,
    handleTabKeyDown,
  };
}

import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import { useCallback, useMemo, useRef, type MouseEvent as ReactMouseEvent } from "react";
import type { SessionFamily } from "@pi-web-desktop/contracts/session-family";
import { clearDraft } from "@web/storage/draft-store";
import { dispatchSessionRowContextMenu } from "@web/workspace/sidebar/session-row-context-menu";
import { sessionDeepLink } from "@pi-web-desktop/component-sdk/session-links";
import { archivedFamilyIds, familiesToArchive, familiesToDelete, type SidebarProject } from "@web/workspace/sidebar/session-tree";
import { saveArchiveCollapsed } from "@web/workspace/sidebar/sidebar-prefs";
import { deleteProjectSessions, type SessionMenuActionId } from "@web/workspace/sidebar/sidebar-actions";
import type { ArchiveDeleteScope } from "@web/workspace/sidebar/sidebar-menus";
import type { SidebarMenuAnchor } from "./SidebarMenu";
import { copyText } from "@web/platform/clipboard";
import { errorMessage } from "@pi-web-desktop/contracts/errors";
import type { Props, SessionRow } from "./sidebar-types";
import { ARCHIVE_OLDER_THAN_MS, ARCHIVED_DELETE_AFTER_MS } from "./sidebar-limits";
import { buttonAnchor } from "./sidebar-focus";
import type { useProjectPicker } from "./useProjectPicker";
import type { useSidebarPanels } from "./useSidebarPanels";
import type { useSidebarGroupState } from "./useSidebarGroupState";
import type { useSidebarFeedback } from "./useSidebarFeedback";
import type { useSidebarCatalog } from "./useSidebarCatalog";
import type { useProjectTree } from "./useProjectTree";
import type { useSidebarTreeFocus } from "./useSidebarTreeFocus";
import type { useFamilyActions } from "./useFamilyActions";
import type { useTreeReveal } from "./useTreeReveal";

export function useSidebarMenuActions({
  props, projectPicker, sidebarPanels, groupState, feedback, catalog, projectTree, treeFocus, familyActions,
  treeRevealState,
}: {
  props: Props;
  projectPicker: ReturnType<typeof useProjectPicker>;
  sidebarPanels: ReturnType<typeof useSidebarPanels>;
  groupState: ReturnType<typeof useSidebarGroupState>;
  feedback: ReturnType<typeof useSidebarFeedback>;
  catalog: ReturnType<typeof useSidebarCatalog>;
  projectTree: ReturnType<typeof useProjectTree>;
  treeFocus: ReturnType<typeof useSidebarTreeFocus>;
  familyActions: ReturnType<typeof useFamilyActions>;
  treeRevealState: ReturnType<typeof useTreeReveal>;
}) {
  const { selectedSessionId, onSessionDeleted, onInsertSessionReference } = props;
  const { t } = projectPicker;
  const { sessionsPanelRef } = sidebarPanels;
  const { archiveCollapsed, setArchiveCollapsed } = groupState;
  const { renamingRootId, confirmDeleteRootId, setMenu, showToast, contextMenuFocusRef, focusAfterCommit } = feedback;
  const {
    uiState, allSessions, runningSessionIds, awaitingInputSessionIds, loadSessions, unreadSessionIds,
  } = catalog;
  const { familyByRootId, archiveGroups } = projectTree;
  const { selectedTabButton, groupHeaderButton, archiveBackRef } = treeFocus;
  const {
    setFamilyPinned, markFamilyRead, archiveFamilies, archiveFamily, restoreFamily, startRename, requestDelete,
  } = familyActions;
  const { forkFamily } = treeRevealState;

  // Open in new tab (the row menu's T): the row's session in a browser tab of
  // its own, by the same link its title carries. This tab's selection, cwd and
  // file tabs stay as they are, and nothing is asked of the server here: the
  // new tab loads the session as a reload would. Synchronous inside the menu's
  // click or key press, so the browser counts it as the user's and does not
  // block it as a popup. Its return value says nothing: with noopener the
  // browser returns null whether the tab opened or not.
  const openFamilyInNewTab = useCallback((family: SessionFamily) => {
    if (family.root.transient) return;
    window.open(sessionDeepLink(family.root.id), "_blank", "noopener,noreferrer");
  }, []);

  const runSessionAction = (id: SessionMenuActionId, row: SessionRow, shiftKey: boolean) => {
    const { family } = row;
    switch (id) {
      case "open-new-tab": openFamilyInNewTab(family); break;
      case "insert-into-chat": onInsertSessionReference?.(family.root); break;
      case "copy-id":
        void copyText(family.root.id).then(
          () => showToast(t("session.copied")),
          (error) => showToast(errorMessage(error)),
        );
        break;
      case "pin": setFamilyPinned(family, true); break;
      case "unpin": setFamilyPinned(family, false); break;
      case "rename": startRename(family); break;
      case "fork": void forkFamily(row); break;
      case "mark-read": markFamilyRead(family, true); break;
      case "mark-unread": markFamilyRead(family, false); break;
      case "archive": archiveFamily(family); break;
      case "unarchive": restoreFamily(family); break;
      case "delete": requestDelete(family, shiftKey); break;
    }
  };

  const openRowMenu = useCallback((row: SessionRow, anchor: SidebarMenuAnchor, opener: HTMLElement | null) => {
    if (row.status.transient) return;
    setMenu({ kind: "row", row, anchor, opener });
  }, [setMenu]);

  // Where a right-click's menu opens, and its opener.
  const contextMenuPlace = useCallback((event: ReactMouseEvent): { anchor: SidebarMenuAnchor; opener: HTMLElement | null } => {
    const rowElement = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    // The keyboard's context-menu key reports no pointer position.
    const anchor: SidebarMenuAnchor = event.clientX === 0 && event.clientY === 0 && rowElement
      ? buttonAnchor(rowElement, "start")
      : { kind: "point", x: event.clientX, y: event.clientY };
    // Focus goes back into the row it came from (the keyboard case). An
    // element elsewhere (the composer) is not made the menu's opener, whose
    // next click the menu would take as "close"; it gets focus back after.
    const active = document.activeElement;
    const inRow = active instanceof HTMLElement && rowElement !== null && rowElement.contains(active);
    contextMenuFocusRef.current = !inRow && active instanceof HTMLElement && active !== document.body ? active : null;
    return { anchor, opener: inRow ? active : null };
  }, [contextMenuFocusRef]);

  // Right-click: an extension listening for the downstream event (a pi-web
  // integration) claims the row first; only an unclaimed event opens the
  // built-in menu. A transient row has nothing to offer, so the browser's own
  // menu stays.
  const handleContextMenu = useCallback((row: SessionRow, event: ReactMouseEvent) => {
    const session = row.family.root;
    if (session.id === renamingRootId || session.id === confirmDeleteRootId) return;
    if (dispatchSessionRowContextMenu({
      id: session.id,
      path: session.path,
      cwd: session.cwd,
      name: session.name,
      clientX: event.clientX,
      clientY: event.clientY,
      refresh: () => { void loadSessions(); },
    })) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (session.transient) return;
    event.preventDefault();
    const { anchor, opener } = contextMenuPlace(event);
    openRowMenu(row, anchor, opener);
  }, [confirmDeleteRootId, contextMenuPlace, loadSessions, openRowMenu, renamingRootId]);

  const treeSelectionInput = useMemo(() => ({
    sessions: allSessions,
    uiState,
    runningIds: runningSessionIds,
    awaitingIds: awaitingInputSessionIds,
    unreadIds: unreadSessionIds,
    selectedSessionId,
  }), [allSessions, uiState, runningSessionIds, awaitingInputSessionIds, unreadSessionIds, selectedSessionId]);

  const openGroupMenu = useCallback((project: SidebarProject, anchor: SidebarMenuAnchor, opener: HTMLElement | null) => {
    const now = Date.now();
    const olderCount = familiesToArchive(treeSelectionInput, project.key, ARCHIVE_OLDER_THAN_MS, now).length;
    const allCount = familiesToArchive(treeSelectionInput, project.key, "all", now).length;
    setMenu({ kind: "group", project, olderCount, allCount, anchor, opener });
  }, [treeSelectionInput, setMenu]);
  const handleGroupMenu = useCallback((project: SidebarProject, opener: HTMLElement) => {
    openGroupMenu(project, buttonAnchor(opener, "end"), opener);
  }, [openGroupMenu]);
  const handleGroupContextMenu = useCallback((project: SidebarProject, event: ReactMouseEvent) => {
    event.preventDefault();
    const { anchor, opener } = contextMenuPlace(event);
    openGroupMenu(project, anchor, opener);
  }, [contextMenuPlace, openGroupMenu]);

  // A group menu's two archive items: the same families, by age or all of them.
  const archiveProjectSessions = useCallback((project: SidebarProject, olderThanMs: number | "all") => {
    const ids = familiesToArchive(treeSelectionInput, project.key, olderThanMs, Date.now());
    archiveFamilies(ids.flatMap((id) => {
      const family = familyByRootId.get(id);
      return family ? [family] : [];
    }));
  }, [archiveFamilies, familyByRootId, treeSelectionInput]);

  const archiveOlderSessions = useCallback((project: SidebarProject) => {
    archiveProjectSessions(project, ARCHIVE_OLDER_THAN_MS);
  }, [archiveProjectSessions]);

  const archiveAllSessions = useCallback((project: SidebarProject) => {
    archiveProjectSessions(project, "all");
  }, [archiveProjectSessions]);

  // A project's "Delete all sessions…" (and the archive's deletes): the menu
  // turns into its question, focus on Cancel (the sheet's on a phone), so
  // Enter deletes nothing; Cancel goes back to the list. Delete closes the
  // menu and sends the families the question counts at that moment, running
  // ones kept (the server also keeps one that started since); toasts say how
  // it went. One run per project (or archive scope) at a time.
  const askProjectDelete = useCallback((projectKey: string, askDelete: boolean) => {
    setMenu((current) => (current?.kind === "group" && current.project.key === projectKey ? { ...current, askDelete } : current));
  }, [setMenu]);

  const deletingRunsRef = useRef(new Set<string>());
  const deleteFamilyIds = useCallback(async (runKey: string, ids: readonly string[], focusTarget: () => HTMLElement | null) => {
    setMenu(null);
    if (ids.length === 0 || deletingRunsRef.current.has(runKey)) return;
    deletingRunsRef.current.add(runKey);
    showToast(t("sidebar.deletingSessions"));
    try {
      const outcome = await deleteProjectSessions(ids, fetch);
      for (const id of outcome.deleted) {
        clearDraft(id);
        onSessionDeleted?.(id);
      }
      // A group goes with its last session (in the tree, unless it is
      // current or pinned): focus that fell to the page with it moves on.
      void loadSessions().then(() => focusAfterCommit(focusTarget));
      if (outcome.error !== null) {
        showToast(t("sidebar.deleteFailed", { error: outcome.error }));
        return;
      }
      const count = outcome.deletedRoots.length;
      const parts = [count === 1 ? t("sidebar.deletedOneToast") : t("sidebar.deletedManyToast", { count })];
      if (outcome.running.length > 0) parts.push(t("sidebar.keptRunningToast", { count: outcome.running.length }));
      showToast(parts.join(" · "));
    } finally {
      deletingRunsRef.current.delete(runKey);
    }
  }, [focusAfterCommit, loadSessions, onSessionDeleted, showToast, t, setMenu]);

  const deleteAllProjectSessions = useCallback((project: SidebarProject) => {
    const { ids } = familiesToDelete(treeSelectionInput, project.key);
    void deleteFamilyIds(`project:${project.key}`, ids, () => groupHeaderButton(project.key));
  }, [deleteFamilyIds, groupHeaderButton, treeSelectionInput]);

  // The archive's own menus: a project header's ⋯ (Restore all, Delete
  // all…) and the bar's (fold every project, Restore all, the two deletes).
  // Their counts are live; Restore and Delete take what is archived when
  // chosen. An archived family never runs, so nothing is kept back.
  // A project's archive header (its toggle), else the archive's Back, else the selected tab.
  const archiveHeaderButton = useCallback((projectKey: string | null): HTMLElement | null => {
    const key = projectKey === null ? null : CSS.escape(`archive:${projectKey}`);
    const button = key === null ? null : sessionsPanelRef.current?.querySelector<HTMLElement>(`[data-row-key="${key}"] .session-tree-group-toggle`);
    if (button && button.getClientRects().length > 0) return button;
    const back = archiveBackRef.current;
    return back && back.getClientRects().length > 0 ? back : selectedTabButton();
  }, [selectedTabButton, archiveBackRef, sessionsPanelRef]);

  const familiesOf = useCallback((ids: readonly string[]) => ids.flatMap((id) => {
    const family = familyByRootId.get(id);
    return family ? [family] : [];
  }), [familyByRootId]);

  const handleArchiveGroupMenu = useCallback((project: SidebarProject, opener: HTMLElement) => {
    setMenu({ kind: "archive-group", project, anchor: buttonAnchor(opener, "end"), opener });
  }, [setMenu]);
  const handleArchiveGroupContextMenu = useCallback((project: SidebarProject, event: ReactMouseEvent) => {
    event.preventDefault();
    setMenu({ kind: "archive-group", project, ...contextMenuPlace(event) });
  }, [contextMenuPlace, setMenu]);

  const openArchiveMenu = useCallback((opener: HTMLElement) => {
    setMenu((current) => (current?.kind === "archive" ? null : { kind: "archive", anchor: buttonAnchor(opener, "end"), opener }));
  }, [setMenu]);

  const askArchiveDelete = useCallback((askDelete: ArchiveDeleteScope | undefined) => {
    setMenu((current) => {
      if (current?.kind === "archive") return { ...current, askDelete };
      if (current?.kind === "archive-group") return { ...current, askDelete: askDelete !== undefined };
      return current;
    });
  }, [setMenu]);

  const archiveDeleteIds = useCallback((scope: ArchiveDeleteScope | { projectKey: string }) => archivedFamilyIds(
    treeSelectionInput,
    scope === "all" ? {} : scope === "old" ? { archivedBefore: Date.now() - ARCHIVED_DELETE_AFTER_MS } : scope,
  ), [treeSelectionInput]);

  const deleteArchived = useCallback((scope: ArchiveDeleteScope | { projectKey: string }) => {
    const ids = archiveDeleteIds(scope);
    const runKey = typeof scope === "string" ? `archive:${scope}` : `archive-project:${scope.projectKey}`;
    void deleteFamilyIds(runKey, ids, () => (typeof scope === "string" ? archiveHeaderButton(null) : archiveHeaderButton(scope.projectKey)));
  }, [archiveDeleteIds, archiveHeaderButton, deleteFamilyIds]);

  // Folding the archive's projects: one header, or (Alt+click, the bar's
  // menu) every one of them. Saved per browser, the newest choice last.
  const saveArchiveFolds = useCallback((next: readonly string[]) => {
    setArchiveCollapsed(next);
    saveArchiveCollapsed(next);
  }, [setArchiveCollapsed]);
  const setAllArchiveGroupsExpanded = useCallback((expanded: boolean) => {
    const keys = archiveGroups.map((row) => row.project.key);
    const others = archiveCollapsed.filter((key) => !keys.includes(key));
    saveArchiveFolds(expanded ? others : [...others, ...keys]);
  }, [archiveCollapsed, archiveGroups, saveArchiveFolds]);
  const handleToggleArchiveGroup = useCallback((projectKey: string, all: boolean) => {
    const expanded = archiveCollapsed.includes(projectKey);
    if (all) {
      setAllArchiveGroupsExpanded(expanded);
      return;
    }
    const others = archiveCollapsed.filter((key) => key !== projectKey);
    saveArchiveFolds(expanded ? others : [...others, projectKey]);
  }, [archiveCollapsed, saveArchiveFolds, setAllArchiveGroupsExpanded]);

  return {
    runSessionAction, treeSelectionInput, archiveOlderSessions, archiveAllSessions, askProjectDelete,
    deleteAllProjectSessions, familiesOf, askArchiveDelete, archiveDeleteIds, deleteArchived,
    setAllArchiveGroupsExpanded, openRowMenu, handleContextMenu, handleGroupMenu, handleGroupContextMenu,
    handleArchiveGroupMenu, handleArchiveGroupContextMenu, handleToggleArchiveGroup, openArchiveMenu,
  };
}

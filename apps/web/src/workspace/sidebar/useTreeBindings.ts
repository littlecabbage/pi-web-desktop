import { useLayoutEffect, useCallback, useRef, type RefObject } from "react";
import type { SessionFamily } from "@pi-web-desktop/contracts/session-family";
import { cancelHoverPrefetch } from "@web/client/session-view-prefetch";
import { PROJECT_SHOW_MORE_STEP, type SidebarProject } from "@web/workspace/sidebar/session-tree";
import type { Props } from "./sidebar-types";
import { handOffDisabledKeyFocus } from "./sidebar-focus";
import type { useProjectPicker } from "./useProjectPicker";
import type { useSidebarPanels } from "./useSidebarPanels";
import type { useSidebarGroupState } from "./useSidebarGroupState";
import type { useSidebarFeedback } from "./useSidebarFeedback";
import type { useSidebarCatalog } from "./useSidebarCatalog";
import type { useProjectNavigation } from "./useProjectNavigation";
import type { useProjectTree } from "./useProjectTree";
import type { useSidebarTreeFocus } from "./useSidebarTreeFocus";
import type { useFamilyActions } from "./useFamilyActions";
import type { useSidebarMenuActions } from "./useSidebarMenuActions";
import type { useSidebarGroupActions } from "./useSidebarGroupActions";
import type { useSidebarContextMenu } from "./useSidebarContextMenu";

/**
 * Measure the actual labels before paint, on resize and on locale changes.
 * The compact state also controls the brand and optional Home button.
 */
function useHeaderFit(ref: RefObject<HTMLElement | null>, labels: string): () => void {
  const fit = useCallback(() => {
    const header = ref.current;
    if (!header) return;
    header.dataset.fit = "0";
    if (header.scrollWidth > header.clientWidth) header.dataset.fit = "2";
  }, [ref]);
  useLayoutEffect(() => {
    const header = ref.current;
    if (!header) return;
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(header);
    return () => observer.disconnect();
  }, [ref, fit, labels]);
  return fit;
}

export function useTreeBindings({
  props, projectPicker, sidebarPanels, groupState, feedback, catalog, projectNavigation, projectTree,
  treeFocus, familyActions, menuActions, groupActions, contextMenu,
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
  familyActions: ReturnType<typeof useFamilyActions>;
  menuActions: ReturnType<typeof useSidebarMenuActions>;
  groupActions: ReturnType<typeof useSidebarGroupActions>;
  contextMenu: ReturnType<typeof useSidebarContextMenu>;
}) {
  const { selectedCwd: selectedCwdProp, visible = true } = props;
  const { t, touchRows, selectedCwd } = projectPicker;
  const { changesCount, desktopFiles, sidebarTab } = sidebarPanels;
  const { setProjectLimit, listMode, archiveView } = groupState;
  const {
    renamingRootId, setRenamingRootId, renamingProjectKey, confirmDeleteRootId, setConfirmDeleteRootId,
    focusAfterCommit,
  } = feedback;
  const { uiStateLoaded, loading, error, headerRef } = catalog;
  const { handlePrefetchFamily } = projectNavigation;
  const { model } = projectTree;
  const {
    selectedTabButton, familyRowButton, groupHeaderButton, applyUiState, moveProject, openArchiveView,
    sidebarFocusRef,
  } = treeFocus;
  const {
    archiveFamily, restoreFamily, commitRename, endProjectRename, commitProjectRename, performDelete,
  } = familyActions;
  const {
    openRowMenu, handleContextMenu, handleGroupMenu, handleGroupContextMenu, handleArchiveGroupMenu,
    handleArchiveGroupContextMenu, handleToggleArchiveGroup,
  } = menuActions;
  const {
    handleGroupNew, handleSelectFamily, handleToggleGroup, handleShowMore, handleShowLess,
    handleToggleRecentSection, handleTogglePinned, handleOpenOtherProject,
  } = groupActions;
  const { activeMenuRowKey } = contextMenu;

  const treeLayout = touchRows ? "mobile" : "desktop";
  // Until pins and archive have loaded, archived rows would flash in.
  const treeLoading = loading || !uiStateLoaded;
  const treeProps = {
    layout: treeLayout,
    loading: treeLoading,
    error,
    // A closed sidebar's trees keep their rows (the next open shows them) but stop
    // their clocks; see SessionTreeProps.visible.
    visible,
    renamingRootId,
    renamingProjectKey,
    confirmDeleteRootId,
    activeMenuRowKey,
    onSelectFamily: handleSelectFamily,
    onPrefetchFamily: handlePrefetchFamily,
    onPrefetchCancel: cancelHoverPrefetch,
    onToggleGroup: handleToggleGroup,
    onShowMoreProjects: () => setProjectLimit((limit) => limit + PROJECT_SHOW_MORE_STEP),
    onShowMore: handleShowMore,
    onShowLess: handleShowLess,
    onTogglePinned: handleTogglePinned,
    onToggleRecentSection: handleToggleRecentSection,
    onArchiveFamily: archiveFamily,
    onRestoreFamily: restoreFamily,
    onOpenRowMenu: openRowMenu,
    onRowContextMenu: handleContextMenu,
    onRenameCommit: (family: SessionFamily, value: string) => { void commitRename(family, value); },
    onRenameCancel: () => setRenamingRootId(null),
    onRenameProjectCommit: commitProjectRename,
    onRenameProjectCancel: () => { if (renamingProjectKey) endProjectRename(renamingProjectKey); },
    onDeleteConfirm: (family: SessionFamily) => { void performDelete(family); },
    onDeleteCancel: () => {
      const rootId = confirmDeleteRootId;
      setConfirmDeleteRootId(null);
      // Cancel goes with the confirmation: the row's own button takes focus.
      if (rootId) focusAfterCommit(() => familyRowButton(rootId));
    },
    onGroupNew: handleGroupNew,
    onGroupMenu: handleGroupMenu,
    onGroupContextMenu: handleGroupContextMenu,
    onPinEmptyGroup: (project: SidebarProject) => {
      void applyUiState({ action: "pin-project", projectKey: project.key, root: project.root, pinned: true });
      // The button goes with the pin: its group's header takes the focus.
      focusAfterCommit(() => groupHeaderButton(project.key));
    },
    onToggleArchiveGroup: handleToggleArchiveGroup,
    onArchiveGroupMenu: handleArchiveGroupMenu,
    onArchiveGroupContextMenu: handleArchiveGroupContextMenu,
    onOpenOtherProject: handleOpenOtherProject,
    onOpenArchive: () => openArchiveView(),
    // The archive view has no group rows: only the main tree's can be dragged.
    onMoveGroup: moveProject,
  } as const;

  const explorerCwd = selectedCwd ?? selectedCwdProp ?? null;
  const changedFilesTitle = explorerCwd && changesCount > 0 ? t("sidebar.changedFiles", { count: changesCount }) : undefined;
  // When a commit disables the focused Changes action, move focus before
  // the browser blurs it and clears the sidebar's record of the focused key.
  const changesKeyRef = useRef<HTMLButtonElement>(null);
  const changesKeyDisabled = !explorerCwd || changesCount === 0;
  useLayoutEffect(() => {
    const key = changesKeyRef.current;
    if (!changesKeyDisabled || !key || sidebarFocusRef.current !== key) return;
    handOffDisabledKeyFocus(document, key, selectedTabButton());
  }, [changesKeyDisabled, selectedTabButton, sidebarFocusRef]);
  // The desktop rail has its own search. The mobile toolbar follows its active tab.
  const sessionsShown = sidebarTab === "sessions";
  const searchesFiles = sidebarTab === "files" && explorerCwd !== null;
  // Sort by date is pressed while the recent list is in view: not on the
  // files tab, nor under the archive view.
  const listModePressed = listMode === "recent" && sessionsShown && !archiveView;
  // What the toolbar row's widths depend on: New's label, and the tabs (the
  // chosen tab's label is bolder, the files tab carries the count). The
  // brand's text reports its own changes (fitHeader).
  const fitHeader = useHeaderFit(headerRef, (desktopFiles
    ? ["desktop", t("sidebar.new")]
    : ["tabs", t("sidebar.tabSessions"), t("sidebar.tabFiles"), t("sidebar.new"), explorerCwd && changesCount > 0 ? changesCount : "", sidebarTab]
  ).join("\n"));
  const archivedCount = model.archivedCount;

  return {
    treeProps, explorerCwd, changedFilesTitle, changesKeyRef, changesKeyDisabled, sessionsShown, searchesFiles,
    listModePressed, fitHeader, archivedCount,
  };
}

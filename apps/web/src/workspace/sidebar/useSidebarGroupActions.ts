import { useEffect, useCallback } from "react";
import type { SessionFamily } from "@pi-web-desktop/contracts/session-family";
import { newSessionDeepLink } from "@pi-web-desktop/component-sdk/session-links";
import {
  isGroupExpanded,
  PINNED_MORE_KEY,
  showLessFamilies,
  showMoreFamilies,
  type RecentSection,
  type SidebarListMode,
  type SidebarProject,
} from "@web/workspace/sidebar/session-tree";
import { saveListMode, savePinnedCollapsed, saveRecentCollapsed } from "@web/workspace/sidebar/sidebar-prefs";
import { newSessionTargetForProject } from "@web/workspace/projects/new-session-context";
import type { Props, SessionRow } from "./sidebar-types";
import type { useProjectPicker } from "./useProjectPicker";
import type { useSidebarPanels } from "./useSidebarPanels";
import type { useSidebarGroupState } from "./useSidebarGroupState";
import type { useSidebarFeedback } from "./useSidebarFeedback";
import type { useProjectNavigation } from "./useProjectNavigation";
import type { useProjectTree } from "./useProjectTree";
import type { useSidebarTreeFocus } from "./useSidebarTreeFocus";
import type { useTreeReveal } from "./useTreeReveal";

export function useSidebarGroupActions({
  props, projectPicker, sidebarPanels, groupState, feedback, projectNavigation, projectTree, treeFocus,
  treeRevealState,
}: {
  props: Props;
  projectPicker: ReturnType<typeof useProjectPicker>;
  sidebarPanels: ReturnType<typeof useSidebarPanels>;
  groupState: ReturnType<typeof useSidebarGroupState>;
  feedback: ReturnType<typeof useSidebarFeedback>;
  projectNavigation: ReturnType<typeof useProjectNavigation>;
  projectTree: ReturnType<typeof useProjectTree>;
  treeFocus: ReturnType<typeof useSidebarTreeFocus>;
  treeRevealState: ReturnType<typeof useTreeReveal>;
}) {
  const { selectedSessionId, desktopFilesHost, desktopFilesVisible = true } = props;
  const { setSelectedCwd, filesPickerRef } = projectPicker;
  const { desktopFiles, sidebarTab } = sidebarPanels;
  const {
    groupExpansion, setMoreShown, pinnedCollapsed, setPinnedCollapsed, listMode, setListMode, recentCollapsed,
    setRecentCollapsed, archiveView, setArchiveView,
  } = groupState;
  const { menu, setMenu, filesFocusRef, filesFocusRequest, setFilesFocusRequest, contextMenuFocusRef } = feedback;
  const {
    handleSelectSessionFromList, startNewSessionIn, openDesktopFiles, newSessionCwd, newSessionCwdGone,
    askFolderForNewSession,
  } = projectNavigation;
  const { shownGroupExpansion, model, archiveRows, projectByKey } = projectTree;
  const { saveGroupChoices, switchTab } = treeFocus;
  const { openRevealRef } = treeRevealState;

  // A group's "+": a new session at once. The current project starts in the
  // sidebar's worktree, another one in its root (the main checkout); the bar
  // above the fresh composer picks another worktree. The group's own key and
  // root go along, so a worktree is never taken for another project, and a
  // pinned project without sessions keeps its server identity.
  const handleGroupNew = useCallback((project: SidebarProject, opener: HTMLElement) => {
    setMenu(null);
    const target = newSessionTargetForProject(project, newSessionCwd);
    if (newSessionCwdGone && target.cwd === newSessionCwd) askFolderForNewSession(opener);
    else startNewSessionIn(target);
  }, [askFolderForNewSession, newSessionCwd, newSessionCwdGone, startNewSessionIn, setMenu]);

  const closeMenu = useCallback(() => setMenu(null), [setMenu]);

  // After a right-click menu, focus returns to where it was unless the chosen
  // action put it somewhere (a rename field, a delete confirmation).
  useEffect(() => {
    if (menu !== null) return;
    const previous = contextMenuFocusRef.current;
    contextMenuFocusRef.current = null;
    if (!previous?.isConnected) return;
    const active = document.activeElement;
    if (!active || active === document.body) previous.focus({ preventScroll: true });
  }, [menu, contextMenuFocusRef]);

  // A row whose menu is open can leave the tree (archived or deleted in
  // another window): its menu goes with it.
  const visibleRows = archiveView ? archiveRows : model.rows;
  useEffect(() => {
    if (menu?.kind === "row" && !visibleRows.some((row) => row.key === menu.row.key)) setMenu(null);
    if (menu?.kind === "archive-group" && !visibleRows.some((row) => row.key === `archive:${menu.project.key}`)) setMenu(null);
  }, [menu, visibleRows, setMenu]);

  // Rows are rebuilt on every refresh; the menu acts on the current one.
  const menuRow = menu?.kind === "row"
    ? (visibleRows.find((row): row is SessionRow => row.kind === "session" && row.key === menu.row.key) ?? menu.row)
    : null;

  const handleSelectFamily = useCallback((family: SessionFamily) => {
    handleSelectSessionFromList(family.root);
  }, [handleSelectSessionFromList]);

  // Every group at once: a group's menu, or Alt+click on its header.
  // Re-inserted, so the choices count as the newest ones kept.
  const setAllGroupsExpanded = useCallback((expanded: (project: SidebarProject) => boolean) => {
    const next = { ...groupExpansion };
    for (const project of model.projects) {
      delete next[project.key];
      next[project.key] = expanded(project);
    }
    saveGroupChoices(next, null);
  }, [groupExpansion, model.projects, saveGroupChoices]);

  // Expanding or collapsing a group only changes the view: it never moves the
  // cwd (picking a project does that, in the files tab). With Alt, every
  // group follows the one clicked, as in a Finder outline.
  const handleToggleGroup = useCallback((projectKey: string, all: boolean) => {
    const project = projectByKey.get(projectKey);
    if (!project) return;
    const expanded = !isGroupExpanded(project, shownGroupExpansion);
    if (all) {
      setAllGroupsExpanded(() => expanded);
      return;
    }
    const next = { ...groupExpansion };
    // Re-inserted, so the choice counts as the newest one kept.
    delete next[projectKey];
    next[projectKey] = expanded;
    saveGroupChoices(next, [projectKey]);
  }, [groupExpansion, projectByKey, saveGroupChoices, setAllGroupsExpanded, shownGroupExpansion]);

  // The window a click opens is the one its row offers now (`nextShown`):
  // decided at the click, by position, so a row that turns selected, unread
  // or running later never shifts it.
  const handleShowMore = useCallback((key: string) => {
    const row = model.rows.find((item) => (item.kind === "group-more" && item.projectKey === key)
      || (item.kind === "pinned-more" && key === PINNED_MORE_KEY));
    if (row?.kind !== "group-more" && row?.kind !== "pinned-more") return;
    setMoreShown((prev) => showMoreFamilies(prev, key, row.nextShown));
  }, [model.rows, setMoreShown]);
  const handleShowLess = useCallback((key: string) => {
    setMoreShown((prev) => showLessFamilies(prev, key));
  }, [setMoreShown]);

  // The toolbar's Sort by date: the list switches between project groups and
  // the recent list, and the open session's row is brought into view in the
  // list it switched to, as when it was opened. Its cell is always there, so
  // the row's widths never change with the view: on the files tab or over
  // the archive view it shows the session list, as the recent one (as the
  // search opens the sessions' where the files have none to offer).
  const handleToggleListMode = () => {
    const listInView = sidebarTab === "sessions" && !archiveView;
    const next: SidebarListMode = listInView && listMode === "recent" ? "projects" : "recent";
    if (!listInView) {
      switchTab("sessions");
      if (archiveView) setArchiveView(false);
    }
    setListMode(next);
    saveListMode(next);
    openRevealRef.current = selectedSessionId;
  };
  const handleToggleRecentSection = (section: RecentSection) => {
    const next = recentCollapsed.includes(section)
      ? recentCollapsed.filter((item) => item !== section)
      : [...recentCollapsed, section];
    setRecentCollapsed(next);
    saveRecentCollapsed(next);
  };

  const handleTogglePinned = () => {
    const next = !pinnedCollapsed;
    setPinnedCollapsed(next);
    savePinnedCollapsed(next);
    // Folded, the pinned section drops its "show more" window as a group does.
    if (next) setMoreShown((shown) => showLessFamilies(shown, PINNED_MORE_KEY));
  };

  // Reveal the explorer in the active layout, then move focus once it is visible.
  const revealFiles = useCallback((focusTarget: "project-button" | "project-list") => {
    filesFocusRef.current = focusTarget;
    setFilesFocusRequest((count) => count + 1);
    if (desktopFiles) openDesktopFiles("files");
    else switchTab("files");
  }, [desktopFiles, openDesktopFiles, switchTab, filesFocusRef, setFilesFocusRequest]);

  // "Open in Files" of another project is a deliberate project switch, the
  // same as choosing it in the files' project list.
  const openProjectInFiles = (project: SidebarProject) => {
    if (!project.current) setSelectedCwd(project.root);
    revealFiles("project-button");
  };

  const openProjectInNewTab = (project: SidebarProject) => {
    const { cwd } = newSessionTargetForProject(project, newSessionCwd);
    // Navigation only, synchronous in the menu action so the browser permits it.
    window.open(newSessionDeepLink(cwd), "_blank", "noopener,noreferrer");
  };

  const handleOpenOtherProject = () => {
    revealFiles("project-list");
  };
  // Wait until the picker can be measured before opening its menu.
  const filesShown = desktopFiles ? !!desktopFilesHost && desktopFilesVisible : sidebarTab === "files";
  useEffect(() => {
    const target = filesFocusRef.current;
    if (!target || !filesShown) return;
    filesFocusRef.current = null;
    if (target === "project-list") filesPickerRef.current?.openMenu("project");
    else filesPickerRef.current?.button("project")?.focus({ preventScroll: true });
  }, [filesShown, filesFocusRequest, filesFocusRef, filesPickerRef]);

  return {
    menuRow, setAllGroupsExpanded, openProjectInFiles, openProjectInNewTab, handleGroupNew, handleSelectFamily,
    handleToggleGroup, handleShowMore, handleShowLess, handleToggleRecentSection, handleTogglePinned,
    handleOpenOtherProject, closeMenu, handleToggleListMode,
  };
}

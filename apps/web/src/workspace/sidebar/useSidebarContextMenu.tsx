import type { ReactNode } from "react";
import { familiesToDelete } from "@web/workspace/sidebar/session-tree";
import {
  archiveDeleteQuestion,
  archiveGroupMenuItems,
  archiveMenuItems,
  groupMenuItems,
  projectDeleteQuestion,
  sessionMenuItems,
  uploadMenuItems,
  type DeleteQuestion,
  type SidebarMenuEntry,
} from "@web/workspace/sidebar/sidebar-menus";
import { sessionRowTitle } from "@pi-web-desktop/session-content/session-title";
import { SidebarMenuQuestion } from "./SidebarMenu";
import { withMenuIcons } from "./menu-icons";
import type { useProjectPicker } from "./useProjectPicker";
import type { useSidebarPanels } from "./useSidebarPanels";
import type { useSidebarFeedback } from "./useSidebarFeedback";
import type { useSidebarCatalog } from "./useSidebarCatalog";
import type { useProjectTree } from "./useProjectTree";
import type { useSidebarTreeFocus } from "./useSidebarTreeFocus";
import type { useFamilyActions } from "./useFamilyActions";
import type { useSidebarMenuActions } from "./useSidebarMenuActions";
import type { useSidebarGroupActions } from "./useSidebarGroupActions";

export function useSidebarContextMenu({
  projectPicker, sidebarPanels, feedback, catalog, projectTree, treeFocus, familyActions, menuActions,
  groupActions,
}: {
  projectPicker: ReturnType<typeof useProjectPicker>;
  sidebarPanels: ReturnType<typeof useSidebarPanels>;
  feedback: ReturnType<typeof useSidebarFeedback>;
  catalog: ReturnType<typeof useSidebarCatalog>;
  projectTree: ReturnType<typeof useProjectTree>;
  treeFocus: ReturnType<typeof useSidebarTreeFocus>;
  familyActions: ReturnType<typeof useFamilyActions>;
  menuActions: ReturnType<typeof useSidebarMenuActions>;
  groupActions: ReturnType<typeof useSidebarGroupActions>;
}) {
  const { t, isMobile } = projectPicker;
  const { fileExplorerRef } = sidebarPanels;
  const { menu, showToast } = feedback;
  const { openInFileManager, fileManagerPlatformName, fileManagerLabel } = catalog;
  const { archiveIndex, shownGroupExpansion, model, archiveGroups, projectByKey } = projectTree;
  const { applyUiState, moveProject, openArchiveView } = treeFocus;
  const { restoreFamilies, startProjectRename } = familyActions;
  const {
    runSessionAction, treeSelectionInput, archiveOlderSessions, archiveAllSessions, askProjectDelete,
    deleteAllProjectSessions, familiesOf, askArchiveDelete, archiveDeleteIds, deleteArchived,
    setAllArchiveGroupsExpanded,
  } = menuActions;
  const { menuRow, setAllGroupsExpanded, openProjectInFiles, openProjectInNewTab } = groupActions;

  // A menu's delete question (a project's "Delete all sessions…", the
  // archive's deletes); its counts are live.
  const deleteQuestionBody = ({ heading, headingTitle, notes, count }: DeleteQuestion, onConfirm: () => void, onCancel: () => void): ReactNode => (
    <SidebarMenuQuestion
      heading={heading}
      headingTitle={headingTitle}
      notes={notes}
      confirmLabel={t("sidebar.deleteCount", { count })}
      confirmDisabled={count === 0}
      cancelLabel={t("sidebar.cancel")}
      sheet={isMobile}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );

  // The open menu: its items (apps/web/src/workspace/sidebar/sidebar-menus.ts), with this render's
  // actions, and its delete question when it asks one.
  let menuTitle: string | undefined;
  let menuLabel = "";
  // Room for "Archive sessions older than 7 days · N".
  let menuWidth: number | undefined;
  let menuEntries: SidebarMenuEntry[] | undefined;
  let menuBody: ReactNode = null;
  if (menu?.kind === "row" && menuRow) {
    const row = menuRow;
    menuTitle = sessionRowTitle(row.family.root);
    menuLabel = t("sidebar.sessionActions");
    menuEntries = sessionMenuItems(row, t, (id, shiftKey) => runSessionAction(id, row, shiftKey));
  } else if (menu?.kind === "group") {
    // The project as the tree has it now: pinned, unpinned, renamed or moved in another window while the menu is open.
    const project = projectByKey.get(menu.project.key) ?? menu.project;
    const deletable = familiesToDelete(treeSelectionInput, project.key);
    menuTitle = project.name;
    menuLabel = t("sidebar.projectActions", { name: project.name });
    menuEntries = groupMenuItems({
      project,
      projects: model.projects,
      groupExpansion: shownGroupExpansion,
      olderCount: menu.olderCount,
      allCount: menu.allCount,
      archivedCount: archiveIndex.countByProject.get(project.key) ?? 0,
      deletableCount: deletable.ids.length,
      fileManagerLabel: fileManagerPlatformName === null ? null : fileManagerLabel,
    }, {
      setPinned: (pinned) => { void applyUiState({ action: "pin-project", projectKey: project.key, root: project.root, pinned }); },
      rename: () => startProjectRename(project),
      resetName: () => { void applyUiState({ action: "rename-project", projectKey: project.key, name: null }); },
      openInFiles: () => openProjectInFiles(project),
      openInNewTab: () => openProjectInNewTab(project),
      openInFileManager: () => {
        void openInFileManager({ cwd: project.root }).then((error) => {
          if (error) showToast(error);
        });
      },
      move: (anchorKey, position) => moveProject(project.key, anchorKey, position),
      setAllExpanded: setAllGroupsExpanded,
      archiveOlder: () => archiveOlderSessions(project),
      archiveAll: () => archiveAllSessions(project),
      viewArchived: () => openArchiveView(project.key),
      askDelete: () => askProjectDelete(project.key, true),
    }, t);
    if (menu.askDelete) {
      menuBody = deleteQuestionBody(
        projectDeleteQuestion(project, deletable, menu.allCount, t),
        () => deleteAllProjectSessions(project),
        () => askProjectDelete(project.key, false),
      );
    }
    menuWidth = 264;
  } else if (menu?.kind === "archive-group") {
    const project = archiveGroups.find((row) => row.project.key === menu.project.key)?.project ?? menu.project;
    const scope = { projectKey: project.key };
    const ids = archiveDeleteIds(scope);
    menuTitle = project.name;
    menuLabel = t("sidebar.archivedProjectActions", { name: project.name });
    menuEntries = archiveGroupMenuItems(ids.length, {
      restoreAll: () => restoreFamilies(familiesOf(ids)),
      askDelete: () => askArchiveDelete("all"),
    }, t);
    if (menu.askDelete) {
      menuBody = deleteQuestionBody(
        archiveDeleteQuestion(scope, project, ids.length, t),
        () => deleteArchived(scope),
        () => askArchiveDelete(undefined),
      );
    }
    menuWidth = 248;
  } else if (menu?.kind === "upload") {
    menuLabel = t("sidebar.uploadFilesTitle");
    // Picked from the menu's click, so the browser still opens its file dialog.
    menuEntries = uploadMenuItems((kind) => {
      fileExplorerRef.current?.openUploadPicker(kind);
    }, t);
  } else if (menu?.kind === "archive") {
    const all = archiveDeleteIds("all");
    const old = archiveDeleteIds("old");
    menuTitle = t("sidebar.archived");
    menuLabel = t("sidebar.archiveActions");
    menuEntries = archiveMenuItems({
      groupCount: archiveGroups.length,
      foldedCount: archiveGroups.filter((row) => !row.expanded).length,
      allCount: all.length,
      oldCount: old.length,
    }, {
      setAllExpanded: setAllArchiveGroupsExpanded,
      restoreAll: () => restoreFamilies(familiesOf(all)),
      askDelete: askArchiveDelete,
    }, t);
    const scope = menu.askDelete;
    if (scope) {
      menuBody = deleteQuestionBody(
        archiveDeleteQuestion(scope, null, (scope === "old" ? old : all).length, t),
        () => deleteArchived(scope),
        () => askArchiveDelete(undefined),
      );
    }
    menuWidth = 280;
  }
  const menuItems = menuEntries && withMenuIcons(menuEntries);

  // The tree row (and the button in it) that the open menu belongs to.
  const activeMenuRowKey = menu?.kind === "row"
    ? menu.row.key
    : menu?.kind === "group" ? `group:${menu.project.key}`
    : menu?.kind === "archive-group" ? `archive:${menu.project.key}` : null;

  return { activeMenuRowKey, menuTitle, menuLabel, menuWidth, menuBody, menuItems };
}

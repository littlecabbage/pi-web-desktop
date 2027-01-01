import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import { useCallback } from "react";
import type { SessionFamily } from "@pi-web-desktop/contracts/session-family";
import { familyIds, type SidebarProject } from "@web/workspace/sidebar/session-tree";
import { deleteSessionFamily, projectRenameRequest } from "@web/workspace/sidebar/sidebar-actions";
import { chunkForSessionUiRequests } from "@pi-web-desktop/contracts/session-ui-state";
import { manualMarkTime } from "@web/sessions/catalog/unread-markers";
import { sessionRowTitle } from "@pi-web-desktop/session-content/session-title";
import type { Props } from "./sidebar-types";
import { TOAST_TITLE_MAX, shortTitle } from "./sidebar-limits";
import type { useProjectPicker } from "./useProjectPicker";
import type { useSidebarFeedback } from "./useSidebarFeedback";
import type { useSidebarCatalog } from "./useSidebarCatalog";
import type { useSidebarTreeFocus } from "./useSidebarTreeFocus";

export function useFamilyActions({ props, projectPicker, feedback, catalog, treeFocus }: {
  props: Props;
  projectPicker: ReturnType<typeof useProjectPicker>;
  feedback: ReturnType<typeof useSidebarFeedback>;
  catalog: ReturnType<typeof useSidebarCatalog>;
  treeFocus: ReturnType<typeof useSidebarTreeFocus>;
}) {
  const { onSessionDeleted } = props;
  const { t } = projectPicker;
  const {
    setRenamingRootId, setRenamingProjectKey, setConfirmDeleteRootId, selectedSessionIdRef, showToast,
    focusAfterCommit,
  } = feedback;
  const {
    unreadMarks, setUnreadMarks, snapshotUiState, runningSessionIds, loadSessions, serverClockRef,
    unreadSessionIds, readContextRef, sendRead,
  } = catalog;
  const { familyRowButton, groupHeaderButton, applyUiState, openArchiveView } = treeFocus;

  // A session family's pin and archive flags live on its root session.
  const setFamilyPinned = useCallback((family: SessionFamily, pinned: boolean) => {
    void applyUiState({ action: "set", ids: [family.root.id], pinned });
  }, [applyUiState]);

  // Mark as read is a read like any other: other browsers drop their
  // markers too. Mark as unread stays in this browser, dated after the last
  // read so that read does not clear it at once.
  const markFamilyRead = useCallback((family: SessionFamily, read: boolean) => {
    if (read) {
      const marks = readContextRef.current.unreadMarks;
      sendRead([family.root.id, ...familyIds(family).filter((id) => marks.has(id))]);
    }
    const reads = readContextRef.current.readAt;
    const lastRead = reads && Object.prototype.hasOwnProperty.call(reads, family.root.id) ? reads[family.root.id] : undefined;
    const markedAt = manualMarkTime(serverClockRef.current!.toServer(), lastRead);
    setUnreadMarks((prev) => {
      const next = new Map(prev);
      if (read) {
        for (const id of familyIds(family)) next.delete(id);
      } else {
        // Subagents never carry the marker (loadSessions prunes them).
        next.set(family.root.id, markedAt);
      }
      return next;
    });
  }, [sendRead, serverClockRef, readContextRef, setUnreadMarks]);

  // Unread markers coming back (Undo, a refused archive) with their times,
  // except on the session that is open by now: it has been read.
  const restoreUnread = useCallback((entries: ReadonlyArray<readonly [string, number]>) => {
    if (entries.length === 0) return;
    setUnreadMarks((prev) => {
      const next = new Map(prev);
      for (const [id, at] of entries) {
        if (id !== selectedSessionIdRef.current && !next.has(id)) next.set(id, at);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [selectedSessionIdRef, setUnreadMarks]);

  const archiveFamilies = useCallback((families: readonly SessionFamily[]) => {
    const archivable = families.filter((family) => !family.root.transient);
    if (archivable.length === 0) return;
    const snapshot = snapshotUiState(archivable.map((family) => family.root.id));
    // Archived means dealt with: its unread markers go, and Undo brings them back.
    const memberIds = archivable.flatMap((family) => familyIds(family));
    const unreadBefore = memberIds.flatMap((id): Array<[string, number]> => {
      const at = unreadMarks.get(id);
      return at !== undefined && unreadSessionIds.has(id) ? [[id, at]] : [];
    });
    // A request carries at most MAX_SESSION_UI_IDS_PER_REQUEST families, so a
    // big "Archive sessions older than 7 days" goes in parts; the write queue
    // of useSessionUiState keeps them, and an Undo after them, in order.
    for (const part of chunkForSessionUiRequests(archivable)) {
      const ids = part.map((family) => family.root.id);
      void applyUiState({ action: "set", ids, archived: true }).then((ok) => {
        // A refused part is back in the tree (rolled back): so are its markers.
        if (ok || unreadBefore.length === 0) return;
        const partIds = new Set(part.flatMap((family) => familyIds(family)));
        restoreUnread(unreadBefore.filter(([id]) => partIds.has(id)));
      });
    }
    if (unreadBefore.length > 0) {
      setUnreadMarks((prev) => {
        const next = new Map(prev);
        for (const id of memberIds) next.delete(id);
        return next;
      });
    }
    const message = archivable.length === 1
      ? t("sidebar.archivedToast", { title: shortTitle(sessionRowTitle(archivable[0].root), TOAST_TITLE_MAX) })
      : t("sidebar.archivedManyToast", { count: archivable.length });
    showToast(message, [
      {
        id: "undo",
        label: t("sidebar.undo"),
        onClick: () => {
          for (const entries of chunkForSessionUiRequests(snapshot)) {
            void applyUiState({ action: "restore", entries });
          }
          restoreUnread(unreadBefore);
          // The toast held focus; the first family back in the tree takes it.
          focusAfterCommit(() => familyRowButton(archivable[0].root.id));
        },
      },
      { id: "view", label: t("sidebar.viewArchive"), onClick: () => openArchiveView() },
    ]);
  }, [applyUiState, focusAfterCommit, familyRowButton, openArchiveView, restoreUnread, showToast, snapshotUiState, t, unreadMarks, unreadSessionIds, setUnreadMarks]);

  // The row's archive button. A running family would come straight back, so
  // it is not archived (the row offers no button for it either).
  const archiveFamily = useCallback((family: SessionFamily) => {
    if (familyIds(family).some((id) => runningSessionIds.has(id))) return;
    archiveFamilies([family]);
  }, [archiveFamilies, runningSessionIds]);

  // Out of the archive: one row's Restore, or an archive menu's Restore all
  // (in parts, as a bulk archive goes; Undo after them, in order).
  const restoreFamilies = useCallback((families: readonly SessionFamily[]) => {
    if (families.length === 0) return;
    const ids = families.map((family) => family.root.id);
    const snapshot = snapshotUiState(ids);
    for (const part of chunkForSessionUiRequests(ids)) {
      void applyUiState({ action: "set", ids: part, archived: false });
    }
    const message = families.length === 1
      ? t("sidebar.restoredToast", { title: shortTitle(sessionRowTitle(families[0].root), TOAST_TITLE_MAX) })
      : t("sidebar.restoredManyToast", { count: families.length });
    showToast(message, [
      {
        id: "undo",
        label: t("sidebar.undo"),
        onClick: () => {
          for (const entries of chunkForSessionUiRequests(snapshot)) {
            void applyUiState({ action: "restore", entries });
          }
          // Back in the archive view if it is open; else the tab takes focus.
          focusAfterCommit(() => familyRowButton(families[0].root.id));
        },
      },
    ]);
  }, [applyUiState, familyRowButton, focusAfterCommit, showToast, snapshotUiState, t]);

  const restoreFamily = useCallback((family: SessionFamily) => restoreFamilies([family]), [restoreFamilies]);

  const startRename = useCallback((family: SessionFamily) => {
    if (family.root.transient) return;
    setConfirmDeleteRootId(null);
    setRenamingRootId(family.root.id);
  }, [setConfirmDeleteRootId, setRenamingRootId]);

  const commitRename = useCallback(async (family: SessionFamily, renameValue: string) => {
    const session = family.root;
    const title = sessionRowTitle(session);
    const name = renameValue.trim();
    setRenamingRootId((current) => (current === session.id ? null : current));
    // No-op when unchanged: the fallback title (first message / id) isn't a
    // real stored name, so don't persist it as one. (The rename input seeds
    // from the same collapsed first message, so an untouched rename of a
    // skill-invoked session stays a no-op instead of persisting raw XML.)
    if (renameValue === title || name === (session.name ?? "")) return;
    try {
      await fetch(`/api/sessions/${encodeURIComponent(session.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      void loadSessions();
    } catch {
      // ignore
    }
  }, [loadSessions, setRenamingRootId]);

  // A project's display name is pi-web's own (the UI state file): renaming
  // it never selects the project, nor moves, pins or folds its group. The
  // header's field goes as the name is saved; its toggle takes the focus.
  const startProjectRename = useCallback((project: SidebarProject) => {
    setRenamingProjectKey(project.key);
  }, [setRenamingProjectKey]);

  const endProjectRename = useCallback((projectKey: string) => {
    setRenamingProjectKey((current) => (current === projectKey ? null : current));
    focusAfterCommit(() => groupHeaderButton(projectKey));
  }, [focusAfterCommit, groupHeaderButton, setRenamingProjectKey]);

  const commitProjectRename = useCallback((project: SidebarProject, value: string) => {
    endProjectRename(project.key);
    const request = projectRenameRequest(project, value);
    if (request) void applyUiState(request);
  }, [applyUiState, endProjectRename]);

  const performDelete = useCallback(async (family: SessionFamily) => {
    const session = family.root;
    if (session.transient) return;
    setConfirmDeleteRootId((current) => (current === session.id ? null : current));
    try {
      await deleteSessionFamily(family, fetch, onSessionDeleted);
      void loadSessions();
    } catch {
      // The row stays; the next refresh shows what happened.
    }
  }, [loadSessions, onSessionDeleted, setConfirmDeleteRootId]);

  // Only Shift skips the confirmation (Shift+click, Shift+Enter or Shift+D in the menu).
  const requestDelete = useCallback((family: SessionFamily, shiftKey: boolean) => {
    if (shiftKey) {
      void performDelete(family);
    } else {
      setRenamingRootId(null);
      setConfirmDeleteRootId(family.root.id);
    }
  }, [performDelete, setConfirmDeleteRootId, setRenamingRootId]);

  return {
    setFamilyPinned, markFamilyRead, archiveFamilies, archiveFamily, restoreFamily, startRename, requestDelete,
    restoreFamilies, startProjectRename, commitRename, endProjectRename, commitProjectRename, performDelete,
  };
}

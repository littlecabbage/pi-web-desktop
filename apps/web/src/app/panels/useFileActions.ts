import { useCallback } from "react";
import { panelTabAfterClosing } from "@web/workspace/tabs/panel-tab-order";
import { dropDeletedFileTabs, movedFilePath, openFileTab, retargetFileTabId, retargetFileTabs } from "@web/workspace/tabs/file-tab-state";
import { dropFileDrafts, moveFileDrafts } from "@web/workspace/files/drafts/file-drafts";
import { getFileName, normalizeFilePathSlashes } from "@pi-web-desktop/contracts/file-paths";
import { SPLIT_PANEL_MIN_WIDTH } from "@web/workspace/layout/panel-layout";
import type { FileLinkTarget } from "@web/content/file-links/file-links";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useTopPanels } from "./useTopPanels";
import type { useFileTabs } from "@web/workspace/tabs/useFileTabs";
import type { useWorkspaceTabs } from "@web/workspace/tabs/useWorkspaceTabs";
import type { usePanelTabs } from "./usePanelTabs";

export function useFileActions({ initialization, selection, layout, panels, fileState, workspaceState, panelTabsState }: {
  initialization: ReturnType<typeof useAppInitialization>;
  selection: ReturnType<typeof useSessionSelection>;
  layout: ReturnType<typeof usePanelLayout>;
  panels: ReturnType<typeof useTopPanels>;
  fileState: ReturnType<typeof useFileTabs>;
  workspaceState: ReturnType<typeof useWorkspaceTabs>;
  panelTabsState: ReturnType<typeof usePanelTabs>;
}) {
  const { closeView, isMobile } = initialization;
  const { selectedSession } = selection;
  const { setSidebarOpen, setRightPanelOpen, setFilesOpen, setWorkspaceFileId, setSplitFocus } = layout;
  const { setActiveTopPanel } = panels;
  const { fileTabs, setFileTabs, setActiveFileTabId, setKeptFileTabIds, fileWorkspaceStatesRef } = fileState;
  const { setPanelTabOrder } = workspaceState;
  const { panelStripIds } = panelTabsState;

  const handleOpenFile = useCallback((
    openedPath: string,
    fileName: string,
    options?: { sourceSessionId?: string | null; modeHint?: "diff"; target?: FileLinkTarget },
  ) => {
    // One form per file, so every list opens the same tab and a tree move or
    // delete finds it: a Windows path with `/`, as the tree and chat links write
    // it. The changed files carry the server's `C:\p\a.ts` (path.join).
    const filePath = normalizeFilePathSlashes(openedPath);
    const sourceSessionId = options?.sourceSessionId;
    const modeHint = options?.modeHint;
    const tabId = `file:${filePath}`;
    setFileTabs((prev) => openFileTab(prev, {
      fileName,
      filePath,
      modeHint,
      page: options?.target?.page,
      lines: options?.target?.lines,
      sourceSessionId,
      tabId,
    }));
    if (isMobile) {
      setActiveFileTabId(tabId);
      setRightPanelOpen(true);
      setSidebarOpen(false);
    } else {
      closeView();
      setActiveTopPanel(null);
      setSplitFocus("file");
      setWorkspaceFileId(tabId);
      if (window.innerWidth < SPLIT_PANEL_MIN_WIDTH) {
        setFilesOpen(false);
        setRightPanelOpen(false);
      }
    }
  }, [closeView, isMobile, setActiveFileTabId, setActiveTopPanel, setFileTabs, setFilesOpen, setRightPanelOpen, setSidebarOpen, setSplitFocus, setWorkspaceFileId]);

  // The explorer moved, renamed or deleted an entry: open tabs of it (or of
  // anything below a folder) follow it or close, parked workspaces included.
  const handleFileEntryMoved = useCallback((from: string, to: string) => {
    moveFileDrafts((filePath) => movedFilePath(filePath, from, to));
    setFileTabs((prev) => retargetFileTabs(prev, from, to));
    setKeptFileTabIds((ids) => ids.map((id) => retargetFileTabId(id, from, to)));
    setActiveFileTabId((id) => (id ? retargetFileTabId(id, from, to) : id));
    setWorkspaceFileId((id) => (id ? retargetFileTabId(id, from, to) : id));
    setPanelTabOrder((order) => order.map((id) => retargetFileTabId(id, from, to)));
    for (const [key, workspace] of fileWorkspaceStatesRef.current) {
      fileWorkspaceStatesRef.current.set(key, {
        ...workspace,
        tabs: retargetFileTabs(workspace.tabs, from, to),
        activeTabId: workspace.activeTabId ? retargetFileTabId(workspace.activeTabId, from, to) : null,
      });
    }
  }, [fileWorkspaceStatesRef, setActiveFileTabId, setFileTabs, setKeptFileTabIds, setPanelTabOrder, setWorkspaceFileId]);

  const handleFileEntryDeleted = useCallback((deleted: string) => {
    dropFileDrafts((filePath) => movedFilePath(filePath, deleted, deleted) !== null);
    const remaining = dropDeletedFileTabs(fileTabs, deleted);
    if (remaining !== fileTabs) {
      const closing = fileTabs.filter((tab) => !remaining.includes(tab)).map((tab) => tab.id);
      const next = panelTabAfterClosing(panelStripIds, closing);
      setFileTabs(remaining);
      setWorkspaceFileId((id) => id && closing.includes(id) ? remaining.at(-1)?.id ?? null : id);
      if (isMobile) {
        setActiveFileTabId((id) => (id && closing.includes(id) ? next : id));
        if (!next) setRightPanelOpen(false);
      }
    }
    for (const [key, workspace] of fileWorkspaceStatesRef.current) {
      const tabs = dropDeletedFileTabs(workspace.tabs, deleted);
      if (tabs === workspace.tabs) continue;
      const activeTabId = tabs.some((tab) => tab.id === workspace.activeTabId) ? workspace.activeTabId : tabs.at(-1)?.id ?? null;
      fileWorkspaceStatesRef.current.set(key, { ...workspace, tabs, activeTabId, open: workspace.open && activeTabId !== null });
    }
  }, [fileTabs, panelStripIds, isMobile, fileWorkspaceStatesRef, setActiveFileTabId, setFileTabs, setRightPanelOpen, setWorkspaceFileId]);

  const handleOpenLinkedFile = useCallback((filePath: string, target?: FileLinkTarget) => {
    handleOpenFile(filePath, getFileName(filePath), { sourceSessionId: selectedSession?.id ?? null, target });
  }, [handleOpenFile, selectedSession?.id]);

  return { handleOpenFile, handleFileEntryMoved, handleFileEntryDeleted, handleOpenLinkedFile };
}

import { useCallback } from "react";
import { saveFileViewerState, saveParkedFileViewerState, switchFileWorkspace } from "@web/workspace/tabs/file-tab-state";
import { sideTabsKey } from "@web/workspace/tabs/side-tab-state";
import type { FileViewerState } from "@web/workspace/files/viewer/file-viewer-state";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useFileTabs } from "@web/workspace/tabs/useFileTabs";
import type { useSideChatTabs } from "@web/workspace/tabs/useSideChatTabs";

export function useFileWorkspace({ initialization, layout, fileState, sideState }: {
  initialization: ReturnType<typeof useAppInitialization>;
  layout: ReturnType<typeof usePanelLayout>;
  fileState: ReturnType<typeof useFileTabs>;
  sideState: ReturnType<typeof useSideChatTabs>;
}) {
  const { isMobile } = initialization;
  const { rightPanelOpen, setRightPanelOpen, setWorkspaceFileId } = layout;
  const {
    fileTabs, setFileTabs, activeFileTabId, setActiveFileTabId, viewerId, setKeptFileTabIds,
    fileWorkspaceStatesRef, setFileWorkspaceGeneration, fileWorkspaceGenerationRef,
  } = fileState;
  const { agentTabs, setAgentTabs, sideTabOwnerRef, sideTabsReadyRef, sideTabsSavedOnWorkspaceSwitchRef } = sideState;

  const rememberSideTabs = useCallback((key: string) => {
    try {
      const tabs = agentTabs.filter((tab) => tab.side);
      // A session without side tabs keeps no entry: one per visited session otherwise.
      if (!tabs.length) {
        window.sessionStorage.removeItem(sideTabsKey(key));
        return;
      }
      window.sessionStorage.setItem(sideTabsKey(key), JSON.stringify({
        tabs,
        activeId: tabs.some((tab) => `agent:${tab.sessionId}` === activeFileTabId) ? activeFileTabId : null,
        open: rightPanelOpen,
      }));
    } catch { /* storage is optional */ }
  }, [agentTabs, activeFileTabId, rightPanelOpen]);

  const handleFileViewerStateChange = useCallback((
    generation: number,
    tabId: string,
    viewerRevision: number,
    viewerState: FileViewerState,
  ) => {
    if (generation !== fileWorkspaceGenerationRef.current) {
      saveParkedFileViewerState(fileWorkspaceStatesRef.current, generation, tabId, viewerRevision, viewerState);
      return;
    }
    setFileTabs((prev) => saveFileViewerState(prev, tabId, viewerRevision, viewerState));
  }, [fileWorkspaceGenerationRef, fileWorkspaceStatesRef, setFileTabs]);

  const swapFiles = useCallback((currentKey: string | null, nextKey: string, inherit = false) => {
    const states = fileWorkspaceStatesRef.current;
    const activeFileId = viewerId?.startsWith("file:") ? viewerId : null;
    const current = {
      tabs: fileTabs,
      activeTabId: activeFileId,
      open: Boolean(activeFileId) && (!isMobile || rightPanelOpen),
    };
    // On the first explicit binding keep the files the user was looking at.
    // Navigation to another session, in contrast, starts from that session's own list.
    const copy = inherit && !states.has(nextKey);
    const restored = switchFileWorkspace(states, currentKey, nextKey, current, fileWorkspaceGenerationRef.current);
    const next = copy ? current : restored;
    fileWorkspaceGenerationRef.current += 1;
    setFileWorkspaceGeneration(fileWorkspaceGenerationRef.current);
    setFileTabs(next.tabs);
    setKeptFileTabIds(next.activeTabId ? [next.activeTabId] : []);
    setWorkspaceFileId(next.activeTabId);
    if (isMobile && (!activeFileTabId || activeFileId || activeFileTabId.startsWith("agent:"))) {
      setActiveFileTabId(next.activeTabId);
      if (currentKey) setRightPanelOpen(next.open);
    }
  }, [activeFileTabId, fileTabs, isMobile, rightPanelOpen, viewerId, fileWorkspaceGenerationRef, fileWorkspaceStatesRef, setActiveFileTabId, setFileTabs, setFileWorkspaceGeneration, setKeptFileTabIds, setRightPanelOpen, setWorkspaceFileId]);

  const changeFileWorkspace = useCallback((currentKey: string | null, nextKey: string) => {
    if (currentKey === nextKey) return;
    swapFiles(currentKey, nextKey);
    // Subagent tabs are project-scoped; side tabs are saved under their main session.
    setAgentTabs((tabs) => tabs.filter((tab) => tab.side));
    if (sideTabsReadyRef.current && sideTabOwnerRef.current) {
      rememberSideTabs(sideTabOwnerRef.current);
      sideTabsSavedOnWorkspaceSwitchRef.current = true;
    }
    if (!isMobile && activeFileTabId?.startsWith("agent:")) {
      setActiveFileTabId(null);
      if (currentKey) setRightPanelOpen(false);
    }
  }, [activeFileTabId, isMobile, rememberSideTabs, swapFiles, setActiveFileTabId, setAgentTabs, setRightPanelOpen, sideTabOwnerRef, sideTabsReadyRef, sideTabsSavedOnWorkspaceSwitchRef]);

  return { rememberSideTabs, changeFileWorkspace, handleFileViewerStateChange };
}

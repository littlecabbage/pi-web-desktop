import { APP_NAME } from "@pi-web-desktop/contracts/brand";
import { useEffect } from "react";
import { getFileName } from "@pi-web-desktop/contracts/file-paths";
import type { useFileTabs } from "@web/workspace/tabs/useFileTabs";
import type { useSideChatTabs } from "@web/workspace/tabs/useSideChatTabs";
import type { useWorkspaceTabs } from "@web/workspace/tabs/useWorkspaceTabs";
import type { usePanelTabs } from "./usePanelTabs";

export function useActivePanel({ fileState, sideState, workspaceState, panelTabsState }: {
  fileState: ReturnType<typeof useFileTabs>;
  sideState: ReturnType<typeof useSideChatTabs>;
  workspaceState: ReturnType<typeof useWorkspaceTabs>;
  panelTabsState: ReturnType<typeof usePanelTabs>;
}) {
  const { fileTabs, activeFileTabId, viewerId } = fileState;
  const { agentTabs } = sideState;
  const { activeCwd } = workspaceState;
  const { longLivedTabs } = panelTabsState;

  const activeFileTab = fileTabs.find((tab) => tab.id === viewerId) ?? null;
  // Subagent work tabs: like files, only the active one is mounted.
  const activeAgentTab = agentTabs.find((tab) => `agent:${tab.sessionId}` === activeFileTabId) ?? null;
  const activeLongLivedTab = longLivedTabs.find((tab) => tab.id === activeFileTabId) ?? null;
  const activeCwdName = activeCwd ? getFileName(activeCwd) || activeCwd : null;
  const windowTitle = activeCwdName ? `${activeCwdName} - ${APP_NAME}` : APP_NAME;

  useEffect(() => {
    const syncWindowTitle = () => {
      if (document.title !== windowTitle) document.title = windowTitle;
    };

    syncWindowTitle();
    const observer = new MutationObserver(syncWindowTitle);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [windowTitle]);

  return { activeFileTab, activeAgentTab, activeLongLivedTab };
}

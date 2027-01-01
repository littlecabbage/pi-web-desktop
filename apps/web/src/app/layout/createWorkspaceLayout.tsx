import { getFileName } from "@pi-web-desktop/contracts/file-paths";
import { FileViewer, TerminalPanel } from "../lazy-panels";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useNavigationState } from "../navigation/useNavigationState";
import type { usePanelLayout } from "./usePanelLayout";
import type { useFileTabs } from "@web/workspace/tabs/useFileTabs";
import type { useTerminalTabs } from "@web/workspace/tabs/useTerminalTabs";
import type { useWorkspaceTabs } from "@web/workspace/tabs/useWorkspaceTabs";
import type { usePanelTabs } from "../panels/usePanelTabs";
import type { useFileWorkspace } from "../navigation/useFileWorkspace";
import type { useChatLinks } from "../navigation/useChatLinks";
import type { useFileActions } from "../panels/useFileActions";
import type { useTerminalActions } from "../panels/useTerminalActions";
import type { useFileQuote } from "../panels/useFileQuote";
import type { useTabClose } from "../panels/useTabClose";
import type { useChatContext } from "./useChatContext";
import type { useActivePanel } from "../panels/useActivePanel";

export function createWorkspaceLayout({
  initialization, navigation, layout, fileState, terminalState, workspaceState, panelTabsState, fileWorkspace,
  links, fileActions, terminalActions, quote, tabs, chatContextState, activePanel,
}: {
  initialization: ReturnType<typeof useAppInitialization>;
  navigation: ReturnType<typeof useNavigationState>;
  layout: ReturnType<typeof usePanelLayout>;
  fileState: ReturnType<typeof useFileTabs>;
  terminalState: ReturnType<typeof useTerminalTabs>;
  workspaceState: ReturnType<typeof useWorkspaceTabs>;
  panelTabsState: ReturnType<typeof usePanelTabs>;
  fileWorkspace: ReturnType<typeof useFileWorkspace>;
  links: ReturnType<typeof useChatLinks>;
  fileActions: ReturnType<typeof useFileActions>;
  terminalActions: ReturnType<typeof useTerminalActions>;
  quote: ReturnType<typeof useFileQuote>;
  tabs: ReturnType<typeof useTabClose>;
  chatContextState: ReturnType<typeof useChatContext>;
  activePanel: ReturnType<typeof useActivePanel>;
}) {
  const { overlay, isMobile } = initialization;
  const { sidebarControlRef, explorerRefreshKey } = navigation;
  const {
    rightPanelOpen, workspaceFileId, setWorkspaceFileId, sessionSplit, setSessionSplit, splitFocus,
    setSplitFocus, dockRight, dockId, dockVisible, rightDockVisible,
  } = layout;
  const { activeFileTabId, viewerId, mountedFileTabs, fileWorkspaceGeneration } = fileState;
  const { terminalTabs, setTerminalTabs } = terminalState;
  const { activeCwd } = workspaceState;
  const { workspaceTabs } = panelTabsState;
  const { handleFileViewerStateChange } = fileWorkspace;
  const { handleAtMention, handleFileLineMention } = links;
  const { handleOpenFile } = fileActions;
  const { handleNewTerminal } = terminalActions;
  const { renderFileQuote } = quote;
  const { handleTerminalClosed } = tabs;
  const { showChat } = chatContextState;
  const { activeFileTab } = activePanel;

  const fileViewers = mountedFileTabs.map((tab) => {
    const isActive = tab.id === viewerId;
    const activeAndOpen = (isMobile ? rightPanelOpen : !overlay.open) && isActive;
    const tabRevision = tab.viewerRevision ?? 0;
    return (
      <div
        key={`${fileWorkspaceGeneration}:${tab.id}:${tabRevision}`}
        data-workspace-viewer=""
        hidden={!isActive}
        style={{ width: "100%", height: "100%" }}
      >
        <FileViewer
          filePath={tab.filePath!}
          cwd={activeCwd ?? undefined}
          sourceSessionId={tab.sourceSessionId}
          gitRefreshKey={explorerRefreshKey}
          initialDisplayMode={tab.initialDisplayMode ?? (isMobile ? undefined : "source")}
          initialPage={tab.page}
          initialLines={tab.lines}
          initialState={tab.viewerState}
          watchEnabled={activeAndOpen}
          onStateChange={(viewerState) => handleFileViewerStateChange(
            fileWorkspaceGeneration,
            tab.id,
            tabRevision,
            viewerState,
          )}
          onMentionLines={activeAndOpen ? handleFileLineMention : undefined}
          onAtMention={handleAtMention}
          renderQuote={activeAndOpen ? renderFileQuote : undefined}
          onOpenFile={(filePath, target) => handleOpenFile(
            filePath,
            getFileName(filePath),
            { sourceSessionId: tab.sourceSessionId, target },
          )}
        />
      </div>
    );
  });

  const terminalId = isMobile ? activeFileTabId : dockId;
  const terminalVisible = isMobile ? rightPanelOpen : dockVisible && (!dockRight || rightDockVisible);
  const terminals = terminalTabs.map((tab) => (
    <div key={tab.id} hidden={tab.id !== terminalId} style={{ width: "100%", height: "100%" }}>
      <TerminalPanel
        tab={tab}
        active={terminalVisible && tab.id === terminalId}
        onNew={() => handleNewTerminal(tab.cwd)}
        onRestart={() => setTerminalTabs((tabs) => tabs.map((item) => item.id === tab.id ? { ...item, closing: "restart" } : item))}
        onClosed={() => handleTerminalClosed(tab)}
        onCloseError={() => setTerminalTabs((tabs) => tabs.map((item) => item.id === tab.id ? { ...item, closing: undefined } : item))}
      />
    </div>
  ));

  const showFiles = (view: "files" | "changes" | "graph") => sidebarControlRef.current?.openDesktopFiles(view);
  const workspaceBar = !isMobile && !overlay.open && showChat;
  const fileActive = workspaceBar && Boolean(activeFileTab);
  const splitActive = workspaceBar && sessionSplit;
  const chatFileCovered = fileActive && !splitActive;
  const fileFocused = fileActive && (!splitActive || splitFocus === "file");
  const focusChat = () => setSplitFocus("chat");
  const focusFile = () => setSplitFocus("file");
  const setWorkspaceSplit = (next: boolean) => {
    if (next === sessionSplit) return;
    if (next) setSplitFocus(fileActive ? "file" : "chat");
    else if (!fileFocused) setWorkspaceFileId(null);
    setSessionSplit(next);
    try {
      localStorage.setItem("pi-web:session-split", String(next));
    } catch {
      // Keep the current page usable when storage is unavailable.
    }
    if (next && !workspaceFileId && workspaceTabs.length > 0) {
      setWorkspaceFileId(workspaceTabs[0].id);
    }
  };

  return {
    fileViewers, terminalVisible, terminals, showFiles, workspaceBar, splitActive, chatFileCovered,
    fileFocused, focusChat, focusFile, setWorkspaceSplit,
  };
}

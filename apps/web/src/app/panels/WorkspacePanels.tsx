import styles from "../shell.module.css";
import { TabBar } from "@web/workspace/tabs/TabBar";
import { LongLivedUiTab } from "@web/chat/extensions/LongLivedUiTab";
import { SessionChatPanel } from "@web/chat/side-chat/SessionChatPanel";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useNotificationSettings } from "../notifications/useNotificationSettings";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useSettingsState } from "./useSettingsState";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useToolbarFeed } from "../toolbar/useToolbarFeed";
import type { useTopPanels } from "./useTopPanels";
import type { useLayoutActions } from "../layout/useLayoutActions";
import type { useFileTabs } from "@web/workspace/tabs/useFileTabs";
import type { useTerminalTabs } from "@web/workspace/tabs/useTerminalTabs";
import type { usePanelTabs } from "./usePanelTabs";
import type { useExplorerRefresh } from "./useExplorerRefresh";
import type { useSessionChanges } from "../navigation/useSessionChanges";
import type { useFileActions } from "./useFileActions";
import type { useSideChatActions } from "./useSideChatActions";
import type { useTabClose } from "./useTabClose";
import type { useFamilyNavigation } from "../navigation/useFamilyNavigation";
import type { useActivePanel } from "./useActivePanel";
import type { createWorkspaceLayout } from "../layout/createWorkspaceLayout";

export function WorkspacePanels({
  initialization, preferences, selection, settings, layout, toolbar, panels, layoutActions, fileState,
  terminalState, panelTabsState, explorerRefresh, sessionChanges, fileActions, sideActions, tabs,
  familyActions, activePanel, workspaceLayout,
}: {
  initialization: ReturnType<typeof useAppInitialization>;
  preferences: ReturnType<typeof useNotificationSettings>;
  selection: ReturnType<typeof useSessionSelection>;
  settings: ReturnType<typeof useSettingsState>;
  layout: ReturnType<typeof usePanelLayout>;
  toolbar: ReturnType<typeof useToolbarFeed>;
  panels: ReturnType<typeof useTopPanels>;
  layoutActions: ReturnType<typeof useLayoutActions>;
  fileState: ReturnType<typeof useFileTabs>;
  terminalState: ReturnType<typeof useTerminalTabs>;
  panelTabsState: ReturnType<typeof usePanelTabs>;
  explorerRefresh: ReturnType<typeof useExplorerRefresh>;
  sessionChanges: ReturnType<typeof useSessionChanges>;
  fileActions: ReturnType<typeof useFileActions>;
  sideActions: ReturnType<typeof useSideChatActions>;
  tabs: ReturnType<typeof useTabClose>;
  familyActions: ReturnType<typeof useFamilyNavigation>;
  activePanel: ReturnType<typeof useActivePanel>;
  workspaceLayout: ReturnType<typeof createWorkspaceLayout>;
}) {
  const { translate, isMobile } = initialization;
  const { soundEnabled, onSoundToggle, playDoneSound, unlockAudio, holdAudio, quoteSelectionEnabled } = preferences;
  const { runningSessionIds } = selection;
  const { modelsRefreshKey } = settings;
  const {
    rightPanelOpen, setRightPanelOpen, setFilesHost, filesVisible, panelVisible, rightPanelFullWidth,
    rightPanelResizer,
  } = layout;
  const { sideChatPrompts, setSideChatPrompts } = toolbar;
  const { openSettingsSection } = panels;
  const { closeRightPanel, handleRightPanelExpandToggle } = layoutActions;
  const { activeFileTabId, setActiveFileTabId } = fileState;
  const { terminalTabs } = terminalState;
  const { longLivedUiFeed, panelTabs, reorderTab } = panelTabsState;
  const { handleExplorerRefresh, handleToolEnd } = explorerRefresh;
  const { handleSessionForked } = sessionChanges;
  const { handleOpenLinkedFile } = fileActions;
  const { handleOpenSubagentTab } = sideActions;
  const { handleCloseFileTab } = tabs;
  const { handleSessionEnded } = familyActions;
  const { activeFileTab, activeAgentTab, activeLongLivedTab } = activePanel;
  const { fileViewers, terminals } = workspaceLayout;
  return (
    <>
      <div
        aria-hidden="true"
        className={`right-panel-overlay-backdrop${panelVisible ? " is-open" : ""}`}
        onClick={closeRightPanel}
      />
      {panelVisible && (
        <div
          {...rightPanelResizer.separatorProps}
          inert={rightPanelFullWidth}
          aria-controls="file-panel"
          className={`panel-resize-handle right-panel-resize-handle${rightPanelResizer.isResizing ? " is-resizing" : ""}`}
          data-resize-handle="right-panel"
          title={`${translate("layout.resizeFilePanel")}: ${translate("layout.resizeHint")}`}
        />
      )}

      {/* Keep the explorer mounted across chat, Git, and tool switches. */}
      <div
        ref={rightPanelResizer.panelRef}
        id="file-panel"
        inert={!panelVisible}
        className={`right-panel-container${panelVisible ? " right-panel-open" : " right-panel-closed"}${rightPanelFullWidth ? " right-panel-full-width" : ""}${rightPanelResizer.isResizing ? " right-panel-resizing" : ""}`}
        style={{
          "--right-panel-width": `${rightPanelResizer.width}px`,
          display: "flex",
          flexDirection: "column",
          borderLeft: "1px solid var(--border)",
          background: "var(--bg)",
        } as React.CSSProperties}
      >
        {!isMobile && (
          <div data-desktop-files="" className={styles.explorer} ref={setFilesHost} hidden={!filesVisible} />
        )}
        {/* Existing side chats and extension tabs remain reachable while the tree is open. */}
        <div style={{
          display: isMobile || panelTabs.length ? "flex" : "none",
          order: filesVisible ? 1 : 0,
          alignItems: "center",
          flexShrink: 0,
          height: "calc(var(--top-bar-height) + env(safe-area-inset-top))",
          paddingTop: "env(safe-area-inset-top)",
          background: "var(--bg-panel)",
          borderBottom: "1px solid var(--border)",
        }}>
          <div style={{ flex: 1, overflow: "hidden" }}>
            <TabBar
              tabs={panelTabs}
              activeTabId={activeFileTabId ?? ""}
              onSelectTab={(id) => { setActiveFileTabId(id); setRightPanelOpen(true); }}
              onCloseTab={handleCloseFileTab}
              onReorderTab={reorderTab}
            />
          </div>
          <button
            type="button"
            className="right-panel-header-button file-panel-expand-button"
            onClick={handleRightPanelExpandToggle}
            aria-controls="file-panel"
            aria-pressed={rightPanelFullWidth}
            title={translate(rightPanelFullWidth ? "files.restorePanelWidth" : "files.expandPanel")}
            aria-label={translate(rightPanelFullWidth ? "files.restorePanelWidth" : "files.expandPanel")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={rightPanelFullWidth
                ? "M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6M3 3l6 6m12-6-6 6M3 21l6-6m12 6-6-6"
                : "M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M3 3l6 6m12-6-6 6M3 21l6-6m12 6-6-6"} />
            </svg>
          </button>
          <button
            type="button"
            onClick={closeRightPanel}
            aria-controls="file-panel"
            aria-expanded={rightPanelOpen}
            title={translate("files.hidePanel")}
            aria-label={translate("files.hidePanel")}
            className="right-panel-header-button"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="2" /><line x1="15" y1="3" x2="15" y2="21" />
            </svg>
          </button>
        </div>

        {/* Keep up to 3 recent file viewers mounted (hidden when inactive) so switching
            tabs is instant and preserves iframe state; inactive tabs disable file watches
            and global selection/keyboard listeners. */}
        <div hidden={!isMobile && !rightPanelOpen} style={{ flex: 1, minHeight: 0, overflow: "hidden", paddingBottom: "env(safe-area-inset-bottom)" }}>
          {isMobile && fileViewers}
          {!activeFileTab?.filePath && !terminalTabs.some((tab) => tab.id === activeFileTabId) && !activeAgentTab && !activeLongLivedTab && (
            <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-dim)", fontSize: 12 }}>
               {translate("files.noneOpen")}
            </div>
          )}
          {isMobile && terminals}
          {activeLongLivedTab && longLivedUiFeed && (
            <LongLivedUiTab key={activeLongLivedTab.id} feed={longLivedUiFeed} requestId={activeLongLivedTab.requestId} />
          )}
          {activeAgentTab && (
            <SessionChatPanel
              key={activeAgentTab.sessionId}
              sessionId={activeAgentTab.sessionId}
              onSessionEnded={handleSessionEnded}
              running={runningSessionIds.has(activeAgentTab.sessionId)}
              initialPrompt={sideChatPrompts[activeAgentTab.sessionId]}
              onInitialPromptConsumed={() => setSideChatPrompts((prev) => {
                if (!(activeAgentTab.sessionId in prev)) return prev;
                const next = { ...prev };
                delete next[activeAgentTab.sessionId];
                return next;
              })}
              modelsRefreshKey={modelsRefreshKey}
              quoteSelectionEnabled={quoteSelectionEnabled}
              onOpenFile={handleOpenLinkedFile}
              onOpenSubagent={handleOpenSubagentTab}
              onSessionForked={(newSessionId, session) => {
                if (isMobile) setRightPanelOpen(false);
                handleSessionForked(newSessionId, session);
              }}
              onOpenSettings={openSettingsSection}
              onToolEnd={handleToolEnd}
              onFilesUploaded={handleExplorerRefresh}
              soundEnabled={soundEnabled}
              onSoundToggle={onSoundToggle}
              playDoneSound={playDoneSound}
              unlockAudio={unlockAudio}
              holdAudio={holdAudio}
            />
          )}
        </div>
      </div>
    </>
  );
}

import { OpenSessionContext } from "@web/sessions/catalog/open-session-context";
import { ComponentHost, ComponentSidebar } from "../component-host/ComponentHost";
import styles from "./shell.module.css";
import { AgentMiniStrip } from "@web/chat/side-chat/AgentMiniStrip";
import { useAppInitialization } from "./bootstrap/useAppInitialization";
import { useNotificationSettings } from "./notifications/useNotificationSettings";
import { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import { useAgentStrip } from "./toolbar/useAgentStrip";
import { useNavigationState } from "./navigation/useNavigationState";
import { useSettingsState } from "./panels/useSettingsState";
import { usePanelLayout } from "./layout/usePanelLayout";
import { useToolbarFeed } from "./toolbar/useToolbarFeed";
import { useTopPanels } from "./panels/useTopPanels";
import { useLayoutActions } from "./layout/useLayoutActions";
import { useFileTabs } from "@web/workspace/tabs/useFileTabs";
import { useTerminalTabs } from "@web/workspace/tabs/useTerminalTabs";
import { useSideChatTabs } from "@web/workspace/tabs/useSideChatTabs";
import { useWorkspaceTabs } from "@web/workspace/tabs/useWorkspaceTabs";
import { usePanelTabs } from "./panels/usePanelTabs";
import { useTabPlacement } from "./layout/useTabPlacement";
import { useFileWorkspace } from "./navigation/useFileWorkspace";
import { useChatLinks } from "./navigation/useChatLinks";
import { useSideTabRestore } from "./navigation/useSideTabRestore";
import { useWorkspaceRestore } from "./bootstrap/useWorkspaceRestore";
import { useSessionNavigation } from "./navigation/useSessionNavigation";
import { useSessionNotifications } from "./notifications/useSessionNotifications";
import { useExplorerRefresh } from "./panels/useExplorerRefresh";
import { useSessionChanges } from "./navigation/useSessionChanges";
import { useFileActions } from "./panels/useFileActions";
import { useTerminalActions } from "./panels/useTerminalActions";
import { useSideChatActions } from "./panels/useSideChatActions";
import { useFileQuote } from "./panels/useFileQuote";
import { useTabClose } from "./panels/useTabClose";
import { useFamilyNavigation } from "./navigation/useFamilyNavigation";
import { useNewSessionContext } from "./navigation/useNewSessionContext";
import { useChatContext } from "./layout/useChatContext";
import { useProjectTrust } from "@web/settings/security/useProjectTrust";
import { useActivePanel } from "./panels/useActivePanel";
import { useViewNavigation } from "./navigation/useViewNavigation";
import { createSidebar } from "./panels/createSidebar";
import { createTrustWarning } from "./toolbar/createTrustWarning";
import { createAgentActions } from "./toolbar/createAgentActions";
import { createChatActions } from "./toolbar/createChatActions";
import { createSessionStats } from "./toolbar/createSessionStats";
import { createSessionTitle } from "./toolbar/createSessionTitle";
import { createComposerStats } from "./toolbar/createComposerStats";
import { createBottomBar } from "./toolbar/createBottomBar";
import { createMinimapToggle } from "./toolbar/createMinimapToggle";
import { createWorkspaceLayout } from "./layout/createWorkspaceLayout";
import { AppToolbar } from "./toolbar/AppToolbar";
import { TopPanelHost } from "./panels/TopPanelHost";
import { ChatWorkspace } from "./layout/ChatWorkspace";
import { TerminalDock } from "./layout/TerminalDock";
import { WorkspacePanels } from "./panels/WorkspacePanels";
import { SettingsHost } from "./panels/SettingsHost";

export function AppShell() {
  const initialization = useAppInitialization();
  const preferences = useNotificationSettings(initialization);
  const selection = useSessionSelection();
  const agentStrip = useAgentStrip(initialization, selection);
  const navigation = useNavigationState(initialization);
  const settings = useSettingsState();
  const layout = usePanelLayout(initialization);
  const toolbar = useToolbarFeed(navigation);
  const panels = useTopPanels({ initialization, selection, settings, layout, toolbar });
  const layoutActions = useLayoutActions({ initialization, selection, navigation, settings, layout, toolbar, panels });
  const fileState = useFileTabs(initialization.isMobile, layout.workspaceFileId);
  const terminalState = useTerminalTabs();
  const sideState = useSideChatTabs();
  const workspaceState = useWorkspaceTabs();
  const panelTabsState = usePanelTabs({ initialization, selection, fileState, terminalState, sideState, workspaceState });
  useTabPlacement({ initialization, layout, fileState, terminalState, panelTabsState });
  const fileWorkspace = useFileWorkspace({ initialization, layout, fileState, sideState });
  const links = useChatLinks({ initialization, navigation, layout, toolbar });
  const sideRestore = useSideTabRestore({ initialization, selection, layout, fileState, terminalState, sideState, fileWorkspace });
  const restoration = useWorkspaceRestore({ initialization, selection, navigation, workspaceState });
  const navigationActions = useSessionNavigation({
    initialization, selection, navigation, layout, toolbar, panels, layoutActions, workspaceState,
    fileWorkspace, sideRestore, restoration,
  });
  const notifications = useSessionNotifications({ initialization, preferences, selection, navigation, navigationActions });
  const explorerRefresh = useExplorerRefresh(navigation);
  const sessionChanges = useSessionChanges({ initialization, selection, navigation, panels, sideRestore, restoration, navigationActions });
  const fileActions = useFileActions({ initialization, selection, layout, panels, fileState, workspaceState, panelTabsState });
  const terminalActions = useTerminalActions({ initialization, layout, fileState, terminalState });
  const sideActions = useSideChatActions({
    initialization, selection, navigation, layout, toolbar, panels, fileState, sideState, navigationActions,
  });
  const quote = useFileQuote({ initialization, preferences, selection, navigation, layout, toolbar, sideState, sideActions });
  const tabs = useTabClose({
    initialization, layout, panels, fileState, terminalState, sideState, panelTabsState, sideActions,
  });
  const familyActions = useFamilyNavigation({ selection, navigation, toolbar, sideState, navigationActions, sessionChanges, tabs });
  const newSessionContext = useNewSessionContext(selection, navigation, workspaceState);
  const chatContextState = useChatContext({
    initialization, selection, navigation, settings, panels, workspaceState, sideRestore, newSessionContext,
  });
  const trust = useProjectTrust(chatContextState.projectTrustCwd, () => {
    settings.setModelsRefreshKey(key => key + 1);
    navigation.setSessionKey(key => key + 1);
  });
  const activePanel = useActivePanel({ fileState, sideState, workspaceState, panelTabsState });
  const views = useViewNavigation({
    initialization, selection, navigation, layout, panels, workspaceState, sideRestore, restoration,
    navigationActions, sideActions,
  });
  const sidebar = createSidebar({
    initialization, preferences, selection, navigation, settings, layout, layoutActions, links, sideRestore,
    navigationActions, explorerRefresh, sessionChanges, fileActions, terminalActions, newSessionContext,
    chatContextState, activePanel, views,
  });
  const trustWarning = createTrustWarning(initialization, chatContextState, trust);
  const agentActions = createAgentActions({ initialization, selection, agentStrip, navigation, layout, toolbar, panels, trustWarning });
  const chatActions = createChatActions({
    initialization, selection, layout, toolbar, panels, familyActions, chatContextState, agentActions,
  });
  const sessionStats = createSessionStats({ initialization, layout, toolbar, panels, chatContextState });
  const title = createSessionTitle({ initialization, selection, layout, panels, layoutActions, chatContextState });
  const composerStats = createComposerStats({ initialization, toolbar, panels, chatContextState });
  const bottomBar = createBottomBar({
    initialization, preferences, selection, agentStrip, toolbar, panels, familyActions, trustWarning,
    agentActions,
  });
  const minimap = createMinimapToggle({ initialization, layout, toolbar, layoutActions, chatContextState });
  const workspaceLayout = createWorkspaceLayout({
    initialization, navigation, layout, fileState, terminalState, workspaceState, panelTabsState,
    fileWorkspace, links, fileActions, terminalActions, quote, tabs, chatContextState, activePanel,
  });

  const { view, overlay, translate, isMobile } = initialization;
  const { selectedSession, activeSessionFamily, runningSessionIds } = selection;
  const { agentStripLocked, agentStripMembers, handleToggleAgentStripLock } = agentStrip;
  const {
    sidebarOpen, showSessions, sidebarPanelOpen, sidebarSettled, rightDockVisible, panelVisible,
    rightPanelFullWidth, sidebarResizer,
  } = layout;
  const { topBarRef, agentStripRef } = toolbar;
  const { activeTopPanel } = panels;
  const { closeSidebar } = layoutActions;
  const { openSessionInPage } = links;
  const { handleSelectSession } = navigationActions;
  const { revealChat, openView } = views;
  const { sidebarContent } = sidebar;
  const { renderProjectTrustWarning } = trustWarning;
  const { workspaceBar, chatFileCovered } = workspaceLayout;

  return (
    <OpenSessionContext.Provider value={openSessionInPage}>
    <div style={{
      display: "flex",
      width: "100%",
      height: "var(--app-viewport-height, 100dvh)",
      paddingLeft: "env(safe-area-inset-left)",
      paddingRight: "env(safe-area-inset-right)",
      overflow: "hidden",
      background: "var(--bg-panel)",
    }}>
      {/* Mobile overlay backdrop */}
      <div
        className="sidebar-overlay-backdrop"
        onClick={closeSidebar}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 199,
          background: "rgba(0,0,0,0.4)",
          opacity: sidebarOpen ? 1 : 0,
          pointerEvents: sidebarOpen ? "auto" : "none",
          transition: "opacity 0.25s ease",
        }}
      />

      {/* Left sidebar */}
      <div
        ref={sidebarResizer.panelRef}
        id="session-sidebar"
        inert={rightPanelFullWidth}
        className={`sidebar-container${sidebarPanelOpen ? " sidebar-open" : " sidebar-closed"}${sidebarSettled && !sidebarPanelOpen ? " sidebar-settled" : ""}${sidebarResizer.isResizing ? " sidebar-resizing" : ""}`}
        style={{
          "--sidebar-width": `${sidebarResizer.width}px`,
          background: "var(--bg-panel)",
          display: "flex",
          flexDirection: "column",
          flexShrink: 0,
          paddingTop: "env(safe-area-inset-top)",
          paddingBottom: "env(safe-area-inset-bottom)",
          zIndex: 200,
        } as React.CSSProperties}
      >
        <div className="workspace-sidebar">
          <ComponentSidebar onLocal={view ? openView : revealChat} />
          <div data-local-sidebar="" style={{ background: "var(--sidebar)", display: "flex", flexDirection: "column", flex: 1, minWidth: 0, minHeight: 0 }}>
            {sidebarContent}
          </div>
        </div>
        <ComponentHost />
      </div>
      {showSessions && (
        <div
          {...sidebarResizer.separatorProps}
          inert={rightPanelFullWidth}
          aria-controls="session-sidebar"
          className={`panel-resize-handle sidebar-resize-handle${sidebarResizer.isResizing ? " is-resizing" : ""}`}
          data-resize-handle="sidebar"
          title={`${translate("layout.resizeSidebar")}: ${translate("layout.resizeHint")}`}
        />
      )}

      {/* Changing the dock is a flex-direction change. Its xterm instances
          stay mounted with the same ids, even when the chat changes. */}
      <div className={styles.workspace} data-workspace-view={overlay.open || undefined} data-panel-open={panelVisible || undefined} data-right-dock={rightDockVisible || undefined}>
      {/* Center: chat */}
      <div inert={rightPanelFullWidth} style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0 }}>
        {/* Top bar with sidebar toggle */}
        <div ref={topBarRef} style={{ flexShrink: 0, background: "var(--bg)" }}>
        <div className={workspaceBar ? styles.header : undefined} data-workspace-bar={workspaceBar || undefined}
          style={{ display: "flex", alignItems: "center", position: "relative", borderBottom: overlay.open ? undefined : "1px solid var(--border)", height: workspaceBar ? undefined : "calc(var(--top-bar-height) + env(safe-area-inset-top))", paddingTop: workspaceBar ? undefined : "env(safe-area-inset-top)" }}>
          <AppToolbar
            initialization={initialization} selection={selection} layout={layout} toolbar={toolbar} panels={panels}
            layoutActions={layoutActions} panelTabsState={panelTabsState} tabs={tabs} chatContextState={chatContextState}
            trustWarning={trustWarning} agentActions={agentActions} chatActions={chatActions} sessionStats={sessionStats}
            title={title} minimap={minimap} workspaceLayout={workspaceLayout}
           />
          <TopPanelHost
            initialization={initialization} selection={selection} agentStrip={agentStrip} toolbar={toolbar} panels={panels}
            navigationActions={navigationActions} sideActions={sideActions} tabs={tabs} familyActions={familyActions}
            newSessionContext={newSessionContext}
           />

        </div>
        {!overlay.open && !chatFileCovered && agentStripMembers && activeSessionFamily && selectedSession && (
          // Hidden, not removed, under the open switcher: a press outside closes that on pointerdown,
          // and a strip coming back into the layout then moved the chat away from under the press.
          <div ref={agentStripRef} style={{ visibility: activeTopPanel === "agents" ? "hidden" : undefined }}>
            <AgentMiniStrip
              rootSession={activeSessionFamily.root}
              members={agentStripMembers}
              selectedSessionId={selectedSession.id}
              runningSessionIds={runningSessionIds}
              onSelectSession={handleSelectSession}
              locked={agentStripLocked}
              onToggleLock={handleToggleAgentStripLock}
            />
          </div>
        )}
        {isMobile && !overlay.open && renderProjectTrustWarning(true)}
        </div>

        <ChatWorkspace
          initialization={initialization} preferences={preferences} selection={selection} navigation={navigation}
          settings={settings} layout={layout} toolbar={toolbar} panels={panels} layoutActions={layoutActions}
          workspaceState={workspaceState} panelTabsState={panelTabsState} links={links} restoration={restoration}
          navigationActions={navigationActions} notifications={notifications} explorerRefresh={explorerRefresh} sessionChanges={sessionChanges}
          fileActions={fileActions} terminalActions={terminalActions} sideActions={sideActions} familyActions={familyActions}
          newSessionContext={newSessionContext} chatContextState={chatContextState} activePanel={activePanel} sidebar={sidebar}
          composerStats={composerStats} bottomBar={bottomBar} workspaceLayout={workspaceLayout}
         />
      </div>
      <TerminalDock
        initialization={initialization} layout={layout} terminalState={terminalState} panelTabsState={panelTabsState}
        tabs={tabs} workspaceLayout={workspaceLayout}
       />
      </div>

      <WorkspacePanels
        initialization={initialization} preferences={preferences} selection={selection} settings={settings}
        layout={layout} toolbar={toolbar} panels={panels} layoutActions={layoutActions} fileState={fileState}
        terminalState={terminalState} panelTabsState={panelTabsState} explorerRefresh={explorerRefresh}
        sessionChanges={sessionChanges} fileActions={fileActions} sideActions={sideActions} tabs={tabs} familyActions={familyActions}
        activePanel={activePanel} workspaceLayout={workspaceLayout}
       />
    </div>
    <SettingsHost
      preferences={preferences} selection={selection} navigation={navigation} settings={settings}
      chatContextState={chatContextState} trust={trust}
     />
    </OpenSessionContext.Provider>
  );
}

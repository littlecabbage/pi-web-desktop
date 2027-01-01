import type {
  ChatTarget,
  ChatNewSession,
  ChatEvents,
  ChatPanels,
  ChatToolbar,
  ChatWorkspace as WorkspaceControls,
  ChatSound,
} from "@web/chat/chat-types";
import { ChatWindow } from "@web/chat/ChatWindow";
import { GetStarted } from "@web/models/onboarding/GetStarted";
import { ComponentBoundary } from "@web/component-host/ComponentHost";
import styles from "../shell.module.css";
import { forgetRequestedCwd } from "@web/app/navigation/forget-requested-cwd";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useNotificationSettings } from "../notifications/useNotificationSettings";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useNavigationState } from "../navigation/useNavigationState";
import type { useSettingsState } from "../panels/useSettingsState";
import type { usePanelLayout } from "./usePanelLayout";
import type { useToolbarFeed } from "../toolbar/useToolbarFeed";
import type { useTopPanels } from "../panels/useTopPanels";
import type { useLayoutActions } from "./useLayoutActions";
import type { useWorkspaceTabs } from "@web/workspace/tabs/useWorkspaceTabs";
import type { usePanelTabs } from "../panels/usePanelTabs";
import type { useChatLinks } from "../navigation/useChatLinks";
import type { useWorkspaceRestore } from "../bootstrap/useWorkspaceRestore";
import type { useSessionNavigation } from "../navigation/useSessionNavigation";
import type { useSessionNotifications } from "../notifications/useSessionNotifications";
import type { useExplorerRefresh } from "../panels/useExplorerRefresh";
import type { useSessionChanges } from "../navigation/useSessionChanges";
import type { useFileActions } from "../panels/useFileActions";
import type { useTerminalActions } from "../panels/useTerminalActions";
import type { useSideChatActions } from "../panels/useSideChatActions";
import type { useFamilyNavigation } from "../navigation/useFamilyNavigation";
import type { useNewSessionContext } from "../navigation/useNewSessionContext";
import type { useChatContext } from "./useChatContext";
import type { useActivePanel } from "../panels/useActivePanel";
import type { createSidebar } from "../panels/createSidebar";
import type { createComposerStats } from "../toolbar/createComposerStats";
import type { createBottomBar } from "../toolbar/createBottomBar";
import type { createWorkspaceLayout } from "./createWorkspaceLayout";

export function ChatWorkspace({
  initialization, preferences, selection, navigation, settings, layout, toolbar, panels, layoutActions,
  workspaceState, panelTabsState, links, restoration, navigationActions, notifications, explorerRefresh,
  sessionChanges, fileActions, terminalActions, sideActions, familyActions, newSessionContext,
  chatContextState, activePanel, sidebar, composerStats, bottomBar, workspaceLayout,
}: {
  initialization: ReturnType<typeof useAppInitialization>;
  preferences: ReturnType<typeof useNotificationSettings>;
  selection: ReturnType<typeof useSessionSelection>;
  navigation: ReturnType<typeof useNavigationState>;
  settings: ReturnType<typeof useSettingsState>;
  layout: ReturnType<typeof usePanelLayout>;
  toolbar: ReturnType<typeof useToolbarFeed>;
  panels: ReturnType<typeof useTopPanels>;
  layoutActions: ReturnType<typeof useLayoutActions>;
  workspaceState: ReturnType<typeof useWorkspaceTabs>;
  panelTabsState: ReturnType<typeof usePanelTabs>;
  links: ReturnType<typeof useChatLinks>;
  restoration: ReturnType<typeof useWorkspaceRestore>;
  navigationActions: ReturnType<typeof useSessionNavigation>;
  notifications: ReturnType<typeof useSessionNotifications>;
  explorerRefresh: ReturnType<typeof useExplorerRefresh>;
  sessionChanges: ReturnType<typeof useSessionChanges>;
  fileActions: ReturnType<typeof useFileActions>;
  terminalActions: ReturnType<typeof useTerminalActions>;
  sideActions: ReturnType<typeof useSideChatActions>;
  familyActions: ReturnType<typeof useFamilyNavigation>;
  newSessionContext: ReturnType<typeof useNewSessionContext>;
  chatContextState: ReturnType<typeof useChatContext>;
  activePanel: ReturnType<typeof useActivePanel>;
  sidebar: ReturnType<typeof createSidebar>;
  composerStats: ReturnType<typeof createComposerStats>;
  bottomBar: ReturnType<typeof createBottomBar>;
  workspaceLayout: ReturnType<typeof createWorkspaceLayout>;
}) {
  const {
    router, initialNavigation, setInitialNavigation, view, viewId, overlay, closeView, translate, isMobile,
  } = initialization;
  const { soundEnabled, onSoundToggle, playDoneSound, unlockAudio, holdAudio, quoteSelectionEnabled } = preferences;
  const { selectedSession, runningSessionIds } = selection;
  const {
    sidebarControlRef, carriedNewSessionChoices, handleNewSessionChoicesChange, initialCwdStatus,
    setInitialCwdStatus, initialCwdError, setInitialCwdError, sessionKey, sessionScrollPositionsRef,
    handleSessionScrollPositionChange, searchTarget, handleSearchTargetHandled,
  } = navigation;
  const { modelsRefreshKey } = settings;
  const {
    sidebarOpen, setViewSidebarOpen, viewSearchRef, setWorkspaceFileId, setDockId, mobileMinimapOpen,
  } = layout;
  const { chatInputRef, bottomBarRef, handleToolbarFeed } = toolbar;
  const { openSessionStatsPanel, openSettingsSection } = panels;
  const { handleSidebarToggle, closeMobileMinimap } = layoutActions;
  const { activeCwd } = workspaceState;
  const { setLongLivedUiFeed } = panelTabsState;
  const { openSessionInPage } = links;
  const { skipWorkspaceRestoreRef } = restoration;
  const { handleSessionCreated, openSessionSearch } = navigationActions;
  const { handleAgentEnd, handleAttentionNeeded } = notifications;
  const { handleExplorerRefresh, handleToolEnd } = explorerRefresh;
  const { handleSessionForked } = sessionChanges;
  const { handleOpenLinkedFile } = fileActions;
  const { handleOpenTerminal } = terminalActions;
  const { handleOpenSubagentTab, handleSideSession } = sideActions;
  const { handleSessionEnded } = familyActions;
  const {
    effectiveNewSessionCwd, newSessionDraftKey, startNewSessionHere, handleStarterProject, handleEmptyProject,
    handleOpenFolderProject,
  } = newSessionContext;
  const { chatCwd, chatProjectKey, newSessionContextBar, showChat, showPlaceholder, noModelsAvailable } = chatContextState;
  const { activeFileTab } = activePanel;
  const { visibility } = sidebar;
  const { renderComposerSessionStats } = composerStats;
  const { renderBottomBarActions } = bottomBar;
  const { fileViewers, terminalVisible, splitActive, chatFileCovered, focusChat, focusFile } = workspaceLayout;
  const targetProps = {
    session: selectedSession,
    searchTarget: searchTarget?.sessionId === selectedSession?.id ? searchTarget : null,
    onSearchTargetHandled: handleSearchTargetHandled,
    initialScrollPosition: selectedSession ? sessionScrollPositionsRef.current.get(selectedSession.id) ?? null : null,
    onScrollPositionChange: handleSessionScrollPositionChange,
    sessionRunning: Boolean(selectedSession && runningSessionIds.has(selectedSession.id)),
  } satisfies ChatTarget;
  const newSessionProps = {
    onStartPrompt: overlay.open ? () => { setWorkspaceFileId(null); closeView(); } : undefined,
    newSessionCwd: effectiveNewSessionCwd,
    newSessionDraftKey,
    projectKey: chatProjectKey,
    newSessionContextBar,
    initialNewSessionChoices: selectedSession === null ? carriedNewSessionChoices : null,
    onNewSessionChoicesChange: handleNewSessionChoicesChange,
  } satisfies ChatNewSession;
  const eventsProps = {
    onAgentEnd: handleAgentEnd,
    onSessionEnded: handleSessionEnded,
    onToolEnd: handleToolEnd,
    onAttentionNeeded: handleAttentionNeeded,
    onSessionCreated: handleSessionCreated,
    onSessionForked: handleSessionForked,
  } satisfies ChatEvents;
  const panelsProps = {
    onSideSession: handleSideSession,
    mobileMinimapOpen,
    onMobileMinimapClose: closeMobileMinimap,
    modelsRefreshKey,
    chatInputRef,
  } satisfies ChatPanels;
  const toolbarProps = {
    onToolbarFeed: handleToolbarFeed,
    onLongLivedUiFeed: setLongLivedUiFeed,
    onSessionStatsPanelOpen: openSessionStatsPanel,
    sessionStatsSlot: !isMobile && !overlay.open && !chatFileCovered && showChat ? renderComposerSessionStats() : undefined,
    bottomBarLeading: !isMobile && !overlay.open && !chatFileCovered && showChat ? renderBottomBarActions() : undefined,
    bottomBarRef,
  } satisfies ChatToolbar;
  const workspaceProps = {
    workspaceFile: isMobile || splitActive ? undefined : fileViewers,
    fileActive: chatFileCovered,
    activeFileName: chatFileCovered ? activeFileTab?.label : undefined,
    terminalOpen: terminalVisible,
    onToggleTerminal: isMobile || !chatCwd ? undefined : () => {
      closeView();
      if (terminalVisible) setDockId(null);
      else handleOpenTerminal(chatCwd);
    },
    onOpenSettings: openSettingsSection,
    onOpenFile: handleOpenLinkedFile,
    onFilesUploaded: handleExplorerRefresh,
    onOpenSubagent: handleOpenSubagentTab,
    quoteSelectionEnabled,
  } satisfies WorkspaceControls;
  const soundProps = {
    soundEnabled,
    onSoundToggle,
    playDoneSound,
    unlockAudio,
    holdAudio,
  } satisfies ChatSound;

  return (
    <>
      {/* Chat content */}
      <div style={{ flex: 1, overflow: "hidden", position: "relative" }}>
        <div className={overlay.open ? view?.containerClass : undefined} style={overlay.open ? undefined : { display: "contents" }}>
        {view && overlay.open && <ComponentBoundary id={viewId}><view.Heading /></ComponentBoundary>}
        {/* Keep transcript rows measurable when a workspace view covers the chat.
            Removing its layout resets the reading position when a run ends. */}
        <div inert={visibility.hidden} aria-hidden={visibility.hidden || undefined}
          className={visibility.showComposer ? view?.composerClass : undefined}
          style={visibility.hidden ? { position: "absolute", inset: 0, visibility: "hidden", overflow: "hidden" }
            : visibility.showComposer ? undefined : { display: "contents" }}>
        <div className={styles.splitContainer} data-session-split={splitActive ? "true" : undefined}>
        <div className={styles.chatPane}
          onFocusCapture={splitActive ? focusChat : undefined}
          onPointerDownCapture={splitActive ? focusChat : undefined}>
        {showChat ? (
          <ChatWindow key={sessionKey}
            {...targetProps}
            {...newSessionProps}
            {...eventsProps}
            {...panelsProps}
            {...toolbarProps}
            {...workspaceProps}
            {...soundProps}
          />
        ) : initialCwdStatus === "validating" ? (
          <div
            role="status"
            style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, padding: 24, color: "var(--text-muted)", textAlign: "center" }}
          >
             <div style={{ fontSize: 14, color: "var(--text)" }}>{translate("workspace.opening")}</div>
            <div style={{ maxWidth: "min(720px, 100%)", overflowWrap: "anywhere", fontFamily: "var(--font-mono)", fontSize: 12 }}>
              {initialNavigation.requestedCwd}
            </div>
          </div>
        ) : initialCwdStatus === "error" ? (
          <div
            role="alert"
            style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, padding: 24, color: "var(--text-muted)", textAlign: "center" }}
          >
             <div style={{ fontSize: 14, color: "var(--danger)" }}>{translate("workspace.unable")}</div>
            <div style={{ maxWidth: "min(720px, 100%)", overflowWrap: "anywhere", fontFamily: "var(--font-mono)", fontSize: 12 }}>
              {initialNavigation.requestedCwd}
            </div>
            <div style={{ maxWidth: 720, fontSize: 12 }}>{initialCwdError}</div>
            {/* A way out without the sidebar (closed at phone width): as
                for a linked session that is gone, the project the sidebar
                adopts next opens a fresh composer (#1879). */}
            <button
              type="button"
              onClick={() => {
                if (initialNavigation.requestedCwd) forgetRequestedCwd(initialNavigation.requestedCwd, router);
                skipWorkspaceRestoreRef.current = true;
                setInitialNavigation((navigation) => ({ ...navigation, requestedCwd: null }));
                setInitialCwdError(null);
                setInitialCwdStatus("idle");
              }}
              style={{
                marginTop: 4,
                padding: "6px 12px",
                border: "1px solid var(--border)",
                borderRadius: 6,
                background: "transparent",
                color: "var(--text)",
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              {translate("workspace.startNewSession")}
            </button>
          </div>
        ) : showPlaceholder ? (
          activeCwd ? (
            <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-muted)", fontSize: 15 }}>
               {translate("workspace.selectSession")}
            </div>
          ) : (
            <div className="project-onboarding-page">
              <GetStarted
                project={{
                  kind: "choose",
                  onStarterProject: handleStarterProject,
                  onEmptyProject: handleEmptyProject,
                  onOpenFolder: handleOpenFolderProject,
                }}
                model={noModelsAvailable ? "pending" : "hidden"}
              />
            </div>
          )
        ) : null}
        </div>
        {splitActive && (
          <div className={styles.filePane} onFocusCapture={focusFile} onPointerDownCapture={focusFile}>
            {activeFileTab ? fileViewers : (
              <div className={styles.filePaneEmpty}>
                <span>{translate("files.noneOpen")}</span>
              </div>
            )}
          </div>
        )}
        </div>
        </div>
        {view && overlay.open && (
          <ComponentBoundary id={viewId}>
            <view.Content catalog={overlay.catalog} freshCwd={selectedSession ? null : effectiveNewSessionCwd}
              onOpenSession={openSessionInPage} onNewSession={startNewSessionHere}
              onPickFolder={(opener, onPicked) => sidebarControlRef.current?.openFolderForNewSession(onPicked, opener)}
              searchRef={viewSearchRef} onSearch={openSessionSearch}
              onPinProject={request => sidebarControlRef.current?.pinProject(request) ?? Promise.resolve(false)}
              onAllProjects={() => {
                setViewSidebarOpen(true);
                if (!sidebarOpen) handleSidebarToggle();
              }}
              onReturn={closeView} />
          </ComponentBoundary>
        )}
        </div>
      </div>
    </>
  );
}

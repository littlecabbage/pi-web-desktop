import { SessionSidebar } from "@web/workspace/sidebar/SessionSidebar";
import { activeSettingsPages, ComponentBoundary } from "@web/component-host/ComponentHost";
import { workspaceVisibility } from "../navigation/use-workspace-view";
import { SettingsSectionIcon } from "@web/settings/SettingsSectionIcon";
import { getLastSettingsSection } from "@pi-web-desktop/component-sdk/settings-navigation";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useNotificationSettings } from "../notifications/useNotificationSettings";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useNavigationState } from "../navigation/useNavigationState";
import type { useSettingsState } from "./useSettingsState";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useLayoutActions } from "../layout/useLayoutActions";
import type { useChatLinks } from "../navigation/useChatLinks";
import type { useSideTabRestore } from "../navigation/useSideTabRestore";
import type { useSessionNavigation } from "../navigation/useSessionNavigation";
import type { useExplorerRefresh } from "./useExplorerRefresh";
import type { useSessionChanges } from "../navigation/useSessionChanges";
import type { useFileActions } from "./useFileActions";
import type { useTerminalActions } from "./useTerminalActions";
import type { useNewSessionContext } from "../navigation/useNewSessionContext";
import type { useChatContext } from "../layout/useChatContext";
import type { useActivePanel } from "./useActivePanel";
import type { useViewNavigation } from "../navigation/useViewNavigation";

export function createSidebar({
  initialization, preferences, selection, navigation, settings, layout, layoutActions, links, sideRestore,
  navigationActions, explorerRefresh, sessionChanges, fileActions, terminalActions, newSessionContext,
  chatContextState, activePanel, views,
}: {
  initialization: ReturnType<typeof useAppInitialization>;
  preferences: ReturnType<typeof useNotificationSettings>;
  selection: ReturnType<typeof useSessionSelection>;
  navigation: ReturnType<typeof useNavigationState>;
  settings: ReturnType<typeof useSettingsState>;
  layout: ReturnType<typeof usePanelLayout>;
  layoutActions: ReturnType<typeof useLayoutActions>;
  links: ReturnType<typeof useChatLinks>;
  sideRestore: ReturnType<typeof useSideTabRestore>;
  navigationActions: ReturnType<typeof useSessionNavigation>;
  explorerRefresh: ReturnType<typeof useExplorerRefresh>;
  sessionChanges: ReturnType<typeof useSessionChanges>;
  fileActions: ReturnType<typeof useFileActions>;
  terminalActions: ReturnType<typeof useTerminalActions>;
  newSessionContext: ReturnType<typeof useNewSessionContext>;
  chatContextState: ReturnType<typeof useChatContext>;
  activePanel: ReturnType<typeof useActivePanel>;
  views: ReturnType<typeof useViewNavigation>;
}) {
  const { initialNavigation, view, viewId, overlay, translate, isMobile } = initialization;
  const { hiddenFinishedSessionIds, handleBackgroundTaskDone } = preferences;
  const { selectedSession, handleSessionsChange, handleRunningSessionIdsChange } = selection;
  const {
    newSessionCwd, sidebarControlRef, handleSidebarNewSessionContext, refreshKey, explorerRefreshKey,
  } = navigation;
  const { setSettingsSection, setSettingsModelsTarget, setSettingsOpenAtHome } = settings;
  const { setViewSidebarOpen, showSessions, filesHost, filesVisible } = layout;
  const { handleSidebarToggle, closeRightPanel, openDesktopFiles } = layoutActions;
  const { handleAtMention, handleInsertSessionReference, handleAtMentions } = links;
  const { initialSessionId, initialLinkedSessionId } = sideRestore;
  const { handleCwdChange } = navigationActions;
  const { handleExplorerRefresh } = explorerRefresh;
  const { handleInitialRestoreDone, handleSessionDeleted } = sessionChanges;
  const { handleOpenFile, handleFileEntryMoved, handleFileEntryDeleted } = fileActions;
  const { handleOpenTerminal } = terminalActions;
  const { effectiveNewSessionCwd } = newSessionContext;
  const { projectTrustCwd } = chatContextState;
  const { activeFileTab } = activePanel;
  const { workspaceActions, openView } = views;

  const visibility = workspaceVisibility(overlay.open, selectedSession?.id ?? null, effectiveNewSessionCwd);
  const sidebarContent = (
    <>
      <SessionSidebar
        selectedSessionId={visibility.selectedSessionId}
        mountedSessionId={visibility.mountedSessionId}
        {...workspaceActions}
        onWorkspaceCatalog={overlay.open ? overlay.setCatalog : undefined}
        renderWorkspaceEntry={view ? fitHeader => (
          <ComponentBoundary id={viewId}>
            <view.Entry active={overlay.open} onOpen={openView} onWidthChange={fitHeader} />
          </ComponentBoundary>
        ) : undefined}
        onCollapseSidebar={() => {
          if (overlay.open && !isMobile) setViewSidebarOpen(false);
          if (!overlay.open || isMobile) handleSidebarToggle();
        }}
        controlRef={sidebarControlRef}
        onNewSessionContextChange={handleSidebarNewSessionContext}
        visible={showSessions}
        desktopFilesHost={isMobile ? undefined : filesHost}
        desktopFilesVisible={filesVisible}
        desktopActiveFilePath={activeFileTab?.filePath}
        onDesktopFilesOpen={openDesktopFiles}
        onDesktopFilesClose={closeRightPanel}
        initialSessionId={overlay.open ? null : initialSessionId}
        initialSessionLinked={initialLinkedSessionId !== null}
        skipInitialProjectSelection={initialNavigation.requestedCwd !== null}
        onInitialRestoreDone={handleInitialRestoreDone}
        refreshKey={refreshKey}
        onSessionDeleted={handleSessionDeleted}
        selectedCwd={selectedSession?.cwd ?? newSessionCwd ?? null}
        onCwdChange={handleCwdChange}
        onOpenFile={handleOpenFile}
        onFileEntryMoved={handleFileEntryMoved}
        onFileEntryDeleted={handleFileEntryDeleted}
        onOpenTerminal={handleOpenTerminal}
        explorerRefreshKey={explorerRefreshKey}
        onExplorerRefresh={handleExplorerRefresh}
        onAtMention={handleAtMention}
        onAtMentions={handleAtMentions}
        onInsertSessionReference={handleInsertSessionReference}
        onBackgroundTaskDone={handleBackgroundTaskDone}
        hiddenFinishedSessionIds={hiddenFinishedSessionIds}
        onRunningSessionIdsChange={handleRunningSessionIdsChange}
        onSessionsChange={handleSessionsChange}
      />
      <div className="sidebar-footer">
        <div className="sidebar-footer-actions">
          <button
            type="button"
            className="sidebar-footer-button"
            onClick={() => {
              setSettingsOpenAtHome(true);
              setSettingsModelsTarget(null);
              setSettingsSection(getLastSettingsSection(projectTrustCwd, undefined, activeSettingsPages().map(page => page.id)));
            }}
            title={translate("common.settings")}
            aria-label={translate("common.settings")}
          >
            <SettingsSectionIcon section="general" size={14} strokeWidth={2} />
            <span>{translate("common.settings")}</span>
          </button>
        </div>
      </div>
    </>
  );

  return { visibility, sidebarContent };
}

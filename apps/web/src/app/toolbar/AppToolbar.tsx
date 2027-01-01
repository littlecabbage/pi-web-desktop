import { SingleToggleGroup, Toggle } from "@pi-web-desktop/ui/ui";
import { sessionRowTitle } from "@pi-web-desktop/session-content/session-title";
import { ComponentBoundary } from "@web/component-host/ComponentHost";
import { ThemeSwitch } from "../ThemeSwitch";
import styles from "../shell.module.css";
import { TabBar } from "@web/workspace/tabs/TabBar";
import { BranchNavigator } from "@web/chat/navigation/BranchNavigator";
import { TOP_BAR_ICON_BUTTON_SIZE } from "../layout/dimensions";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useToolbarFeed } from "./useToolbarFeed";
import type { useTopPanels } from "../panels/useTopPanels";
import type { useLayoutActions } from "../layout/useLayoutActions";
import type { usePanelTabs } from "../panels/usePanelTabs";
import type { useTabClose } from "../panels/useTabClose";
import type { useChatContext } from "../layout/useChatContext";
import type { createTrustWarning } from "./createTrustWarning";
import type { createAgentActions } from "./createAgentActions";
import type { createChatActions } from "./createChatActions";
import type { createSessionStats } from "./createSessionStats";
import type { createSessionTitle } from "./createSessionTitle";
import type { createMinimapToggle } from "./createMinimapToggle";
import type { createWorkspaceLayout } from "../layout/createWorkspaceLayout";

export function AppToolbar({
  initialization, selection, layout, toolbar, panels, layoutActions, panelTabsState, tabs, chatContextState,
  trustWarning, agentActions, chatActions, sessionStats, title, minimap, workspaceLayout,
}: {
  initialization: ReturnType<typeof useAppInitialization>;
  selection: ReturnType<typeof useSessionSelection>;
  layout: ReturnType<typeof usePanelLayout>;
  toolbar: ReturnType<typeof useToolbarFeed>;
  panels: ReturnType<typeof useTopPanels>;
  layoutActions: ReturnType<typeof useLayoutActions>;
  panelTabsState: ReturnType<typeof usePanelTabs>;
  tabs: ReturnType<typeof useTabClose>;
  chatContextState: ReturnType<typeof useChatContext>;
  trustWarning: ReturnType<typeof createTrustWarning>;
  agentActions: ReturnType<typeof createAgentActions>;
  chatActions: ReturnType<typeof createChatActions>;
  sessionStats: ReturnType<typeof createSessionStats>;
  title: ReturnType<typeof createSessionTitle>;
  minimap: ReturnType<typeof createMinimapToggle>;
  workspaceLayout: ReturnType<typeof createWorkspaceLayout>;
}) {
  const { view, viewId, overlay, translate, isMobile, isNarrowMobile } = initialization;
  const { selectedSession } = selection;
  const {
    sidebarOpen, setViewSidebarOpen, viewSearchRef, viewCollapsedSidebar, showSessions, workspaceFileId,
    setWorkspaceFileId, sessionSplit, mobileToolbarMoreOpen, moreControlsLabel,
  } = layout;
  const {
    chatInputRef, topBarRef, bottomBarRef, mobileToolbarRef, branchTree, branchActiveLeafId, branchLabels,
    branchSwitchLocked, sessionHasBranches, handleBranchLeafChange,
  } = toolbar;
  const { activeTopPanel, setActiveTopPanel, openSettingsSection } = panels;
  const { handleSidebarToggle, handleMobileToolbarMoreToggle } = layoutActions;
  const { workspaceTabs, reorderTab } = panelTabsState;
  const { handleCloseFileTab } = tabs;
  const { workspaceProjectName, workspaceBranch, showChat } = chatContextState;
  const { renderProjectTrustWarning } = trustWarning;
  const { renderAgentsButton } = agentActions;
  const { renderChatToolbarActions } = chatActions;
  const { renderSessionStatsButton } = sessionStats;
  const { renderTopBarSessionTitle, renderDebugButton, renderMainFileToggle } = title;
  const { renderMinimapToggle } = minimap;
  const {
    workspaceBar, splitActive, chatFileCovered, fileFocused, focusChat, focusFile, setWorkspaceSplit,
  } = workspaceLayout;
  return (
    <>
      {!showSessions && (
      <button
        onClick={() => {
          if (overlay.open && !isMobile) setViewSidebarOpen(true);
          if (!overlay.open || isMobile || !sidebarOpen) handleSidebarToggle();
        }}
        title={translate("sidebar.show")}
        aria-label={translate("sidebar.show")}
        style={{
          display: "flex", alignItems: "center", justifyContent: "center",
          width: TOP_BAR_ICON_BUTTON_SIZE, height: TOP_BAR_ICON_BUTTON_SIZE, padding: 0,
          background: "none", border: "none", borderRight: "1px solid var(--border)",
          color: "var(--text-muted)", cursor: "pointer", flexShrink: 0,
        }}
        onMouseEnter={(e) => { e.currentTarget.style.color = "var(--text)"; }}
        onMouseLeave={(e) => { e.currentTarget.style.color = "var(--text-muted)"; }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>
      )}
      {workspaceBar && (
        <>
          <button className="workspace-tab" type="button" aria-pressed={!fileFocused}
            onClick={() => {
              if (splitActive) {
                focusChat();
                chatInputRef.current?.focus();
              } else setWorkspaceFileId(null);
            }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 4h16v12H9l-5 4z" />
            </svg>
            {translate("files.sessionTab")}
          </button>
          <div className={styles.tabs}>
            {workspaceTabs.length ? <TabBar tabs={workspaceTabs} activeTabId={fileFocused ? workspaceFileId ?? "" : ""}
              onSelectTab={(id) => { setActiveTopPanel(null); focusFile(); setWorkspaceFileId(id); }}
              onCloseTab={handleCloseFileTab} onReorderTab={reorderTab} />
              : sidebarOpen && selectedSession && (
                <span className={styles.title} dir="auto">
                  {workspaceProjectName && (
                    <>
                      <span className={styles.project}>{workspaceProjectName}</span>
                      <span className={styles.slash} aria-hidden="true">/</span>
                    </>
                  )}
                  <span className={styles.sessionName} title={sessionRowTitle(selectedSession)}>
                    {sessionRowTitle(selectedSession)}
                  </span>
                  {workspaceBranch && (
                    <span className={styles.branch} dir="ltr" title={workspaceBranch}>
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <line x1="6" y1="3" x2="6" y2="15" />
                        <circle cx="18" cy="6" r="3" />
                        <circle cx="6" cy="18" r="3" />
                        <path d="M18 9a9 9 0 0 1-9 9" />
                      </svg>
                      <span>{workspaceBranch}</span>
                    </span>
                  )}
                </span>
              )}
          </div>
        </>
      )}
      {view && overlay.open && (
        <ComponentBoundary id={viewId}>
          <view.Toolbar ThemeSwitch={ThemeSwitch} onSearch={() => viewSearchRef.current?.()}
            onSettings={viewCollapsedSidebar ? () => openSettingsSection("general") : undefined} />
        </ComponentBoundary>
      )}
      {isMobile && !overlay.open && (
        <div
          ref={mobileToolbarRef}
          data-mobile-toolbar="true"
          style={{
            position: "relative",
            display: "flex",
            alignItems: "stretch",
            flex: 1,
            minWidth: 0,
            height: "100%",
          }}
        >
          {isNarrowMobile && renderAgentsButton(true)}
          {isNarrowMobile && (
            <button
              type="button"
              onClick={handleMobileToolbarMoreToggle}
              title={moreControlsLabel}
              aria-label={moreControlsLabel}
              aria-controls="mobile-toolbar-actions"
              aria-expanded={mobileToolbarMoreOpen}
              data-mobile-toolbar-more="true"
              style={{
                position: "relative",
                zIndex: mobileToolbarMoreOpen ? 21 : undefined,
                display: "flex", alignItems: "center", justifyContent: "center",
                width: TOP_BAR_ICON_BUTTON_SIZE, height: TOP_BAR_ICON_BUTTON_SIZE, padding: 0,
                background: mobileToolbarMoreOpen ? "var(--bg-selected)" : "none",
                border: "none", borderRight: "1px solid var(--border)",
                color: mobileToolbarMoreOpen ? "var(--text)" : "var(--text-muted)",
                cursor: "pointer", flexShrink: 0,
              }}
            >
              {mobileToolbarMoreOpen ? (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <line x1="5" y1="5" x2="19" y2="19" /><line x1="19" y1="5" x2="5" y2="19" />
                </svg>
              ) : (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" />
                </svg>
              )}
            </button>
          )}
          {!isNarrowMobile && renderChatToolbarActions(true)}
          {!isNarrowMobile && renderDebugButton(true)}
          {renderSessionStatsButton(true)}
          {renderMinimapToggle(true)}
          {renderMainFileToggle(true)}
          {isNarrowMobile && mobileToolbarMoreOpen && (
            <div
              id="mobile-toolbar-actions"
              role="toolbar"
              aria-label={translate("chat.moreControls")}
              data-mobile-toolbar-actions="true"
              style={{
                position: "absolute",
                top: 0,
                right: 0,
                bottom: 0,
                // Right of the Agents and More buttons, which stay in place.
                left: `calc(2 * ${TOP_BAR_ICON_BUTTON_SIZE})`,
                zIndex: 20,
                display: "flex",
                alignItems: "stretch",
                // More buttons than a 320px phone fits (the Debug button made seven): scroll, never clip.
                overflowX: "auto",
                overflowY: "hidden",
                scrollbarWidth: "none",
                background: "color-mix(in srgb, var(--bg-panel) 94%, var(--bg))",
                boxShadow: "4px 0 18px rgba(0,0,0,0.12)",
                backdropFilter: "blur(10px)",
              }}
            >
              {renderChatToolbarActions(true)}
              {renderDebugButton(true)}
            </div>
          )}
        </div>
      )}
      {!isMobile && (
        !overlay.open && !chatFileCovered && <div className="top-bar-actions" style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", alignItems: "stretch" }}>
          {renderProjectTrustWarning(false)}
          {renderTopBarSessionTitle()}
        </div>
      )}
      {workspaceBar && (
        <SingleToggleGroup<"single" | "split">
          className="workspace-segments workspace-icons" data-workspace-layout=""
          aria-label={translate("files.splitSession")}
          value={sessionSplit ? "split" : "single"}
          onValueChange={(mode) => setWorkspaceSplit(mode === "split")}
        >
          <Toggle className="workspace-segment" value="single" title={translate("files.singleView")} aria-label={translate("files.singleView")}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
            </svg>
          </Toggle>
          <Toggle className="workspace-segment" value="split" title={translate("files.splitSession")} aria-label={translate("files.splitSession")}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <line x1="12" y1="4" x2="12" y2="20" />
            </svg>
          </Toggle>
        </SingleToggleGroup>
      )}
      {workspaceBar && <ThemeSwitch />}
      {!isMobile && renderMainFileToggle(false)}
      {sessionHasBranches && (
        <BranchNavigator
          tree={branchTree}
          activeLeafId={branchActiveLeafId}
          labels={branchLabels}
          onLeafChange={handleBranchLeafChange}
          locked={branchSwitchLocked}
          inline
          placement={!isMobile && !overlay.open && !chatFileCovered && showChat ? "bottom" : "top"}
          containerRef={!isMobile && !overlay.open && !chatFileCovered && showChat ? bottomBarRef : topBarRef}
          open={!overlay.open && activeTopPanel === "branches"}
          hasSession={showChat}
        />
      )}
    </>
  );
}

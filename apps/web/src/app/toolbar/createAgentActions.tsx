import { SessionTitleActions } from "@web/component-host/SessionTitleActions";
import { TOP_BAR_ICON_BUTTON_SIZE } from "../layout/dimensions";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useAgentStrip } from "./useAgentStrip";
import type { useNavigationState } from "../navigation/useNavigationState";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useToolbarFeed } from "./useToolbarFeed";
import type { useTopPanels } from "../panels/useTopPanels";
import type { createTrustWarning } from "./createTrustWarning";

export function createAgentActions({ initialization, selection, agentStrip, navigation, layout, toolbar, panels, trustWarning }: {
  initialization: ReturnType<typeof useAppInitialization>;
  selection: ReturnType<typeof useSessionSelection>;
  agentStrip: ReturnType<typeof useAgentStrip>;
  navigation: ReturnType<typeof useNavigationState>;
  layout: ReturnType<typeof usePanelLayout>;
  toolbar: ReturnType<typeof useToolbarFeed>;
  panels: ReturnType<typeof useTopPanels>;
  trustWarning: ReturnType<typeof createTrustWarning>;
}) {
  const { translate, isNarrowMobile } = initialization;
  const { selectedSession, setSelectedSession, selectedSessionRef, activeSessionFamily } = selection;
  const { agentsBadge, agentsButtonLabel, agentsButtonRef } = agentStrip;
  const { setRefreshKey } = navigation;
  const { setMobileToolbarMoreOpen } = layout;
  const { toolbarFeedRef, sessionStats } = toolbar;
  const { activeTopPanel, setActiveTopPanel, toggleTopPanel } = panels;
  const { renderAgentsBadge } = trustWarning;

  // The Agents switcher's button. A narrow phone shows it left of the More button instead of
  // folding it into that menu: the bar has the room, and the badge stays in sight.
  const renderAgentsButton = (mobile: boolean) => (
    <button
      ref={agentsButtonRef}
      data-top-panel-button="agents"
      type="button"
      // On a narrow phone it sits outside the More menu, so it leaves that menu as it is.
      onClick={() => toggleTopPanel("agents", mobile && !isNarrowMobile)}
      disabled={!activeSessionFamily}
      title={agentsButtonLabel}
      aria-label={agentsButtonLabel}
      aria-pressed={activeTopPanel === "agents"}
      style={{
        position: "relative",
        display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
        width: mobile ? TOP_BAR_ICON_BUTTON_SIZE : undefined,
        height: "100%", padding: mobile ? 0 : "0 12px",
        background: activeTopPanel === "agents" ? "var(--bg-selected)" : "none",
        border: "none",
        borderTop: activeTopPanel === "agents" ? "2px solid var(--accent)" : "2px solid transparent",
        borderRight: "1px solid var(--border)",
        color: activeTopPanel === "agents" ? "var(--text)" : activeSessionFamily ? "var(--text-muted)" : "var(--text-dim)",
        cursor: activeSessionFamily ? "pointer" : "not-allowed", opacity: activeSessionFamily ? 1 : 0.45,
        flexShrink: 0, fontSize: "calc(12px + var(--ui-font-size-offset, 0px))", fontWeight: 500, lineHeight: "16px", whiteSpace: "nowrap",
      }}
      data-mobile-toolbar-action={mobile ? "agents" : undefined}
    >
      <svg width={mobile ? 16 : 13} height={mobile ? 16 : 13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="5" y="7" width="14" height="11" rx="2" /><path d="M9 11h.01M15 11h.01M9 15h6M12 7V4M10 4h4" />
      </svg>
      {!mobile && <span className="top-bar-label">{translate("agentSwitcher.title")}</span>}
      {agentsBadge && agentsBadge.count > 0 && renderAgentsBadge(agentsBadge, mobile)}
    </button>
  );

  const renderSessionTitleActions = (mobile: boolean) => (
    <SessionTitleActions key="session-title"
      mobile={mobile}
      sessionId={selectedSession?.id}
      saved={!!selectedSession && !selectedSession.transient}
      hasMessages={(sessionStats?.userMessages ?? 0) > 0 || (selectedSession?.messageCount ?? 0) > 0}
      onStart={() => {
        setActiveTopPanel(null);
        if (mobile && isNarrowMobile) setMobileToolbarMoreOpen(true);
      }}
      onTitle={(title) => {
        setRefreshKey((key) => key + 1);
        const current = selectedSessionRef.current;
        if (!current || current.id !== selectedSession?.id || current.name !== selectedSession.name) return;
        setSelectedSession((session) => session?.id === current.id && session.name === current.name ? { ...session, name: title } : session);
        toolbarFeedRef.current?.renameSession(current.id, title);
      }}
    />
  );

  return { renderAgentsButton, renderSessionTitleActions };
}

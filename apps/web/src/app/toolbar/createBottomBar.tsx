import type { TopPanel } from "@web/workspace/layout/top-panel-dismiss";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useNotificationSettings } from "../notifications/useNotificationSettings";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useAgentStrip } from "./useAgentStrip";
import type { useToolbarFeed } from "./useToolbarFeed";
import type { useTopPanels } from "../panels/useTopPanels";
import type { useFamilyNavigation } from "../navigation/useFamilyNavigation";
import type { createTrustWarning } from "./createTrustWarning";
import type { createAgentActions } from "./createAgentActions";

export function createBottomBar({
  initialization, preferences, selection, agentStrip, toolbar, panels, familyActions, trustWarning,
  agentActions,
}: {
  initialization: ReturnType<typeof useAppInitialization>;
  preferences: ReturnType<typeof useNotificationSettings>;
  selection: ReturnType<typeof useSessionSelection>;
  agentStrip: ReturnType<typeof useAgentStrip>;
  toolbar: ReturnType<typeof useToolbarFeed>;
  panels: ReturnType<typeof useTopPanels>;
  familyActions: ReturnType<typeof useFamilyNavigation>;
  trustWarning: ReturnType<typeof createTrustWarning>;
  agentActions: ReturnType<typeof createAgentActions>;
}) {
  const { translate } = initialization;
  const { soundEnabled, onSoundToggle } = preferences;
  const { selectedSession, activeSessionFamily } = selection;
  const { agentsBadge, agentsButtonLabel, agentsButtonRef } = agentStrip;
  const { branchTree, systemPrompt, systemTools, sessionHasBranches, systemBtnRef } = toolbar;
  const { activeTopPanel, toggleTopPanel, handleSystemInfoToggle } = panels;
  const { handleViewFullHistory } = familyActions;
  const { renderAgentsBadge } = trustWarning;
  const { renderSessionTitleActions } = agentActions;

  const renderBottomBarActions = () => {
    const iconBtn = (
      key: string,
      props: {
        onClick: () => void;
        disabled?: boolean;
        title: string;
        ariaLabel: string;
        pressed?: boolean;
        panelKey?: TopPanel;
        activeColor?: string;
        ref?: React.Ref<HTMLButtonElement>;
        children: React.ReactNode;
      },
    ) => (
      <button
        key={key}
        ref={props.ref}
        type="button"
        data-top-panel-button={props.panelKey}
        onClick={props.onClick}
        disabled={props.disabled}
        title={props.title}
        aria-label={props.ariaLabel}
        aria-pressed={props.pressed}
        style={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 32,
          height: 28,
          padding: 0,
          border: "none",
          borderRadius: 6,
          background: props.pressed ? "var(--bg-selected)" : "transparent",
          color: props.pressed
            ? "var(--text)"
            : props.disabled
              ? "var(--text-dim)"
              : (props.activeColor ?? "var(--text-muted)"),
          opacity: props.disabled ? 0.45 : 1,
          cursor: props.disabled ? "not-allowed" : "pointer",
          flexShrink: 0,
        }}
        onMouseEnter={(event) => {
          if (props.disabled) return;
          event.currentTarget.style.background = props.pressed ? "var(--bg-selected)" : "var(--bg-hover)";
          event.currentTarget.style.color = props.activeColor ?? "var(--text)";
        }}
        onMouseLeave={(event) => {
          event.currentTarget.style.background = props.pressed ? "var(--bg-selected)" : "transparent";
          event.currentTarget.style.color = props.pressed
            ? "var(--text)"
            : props.disabled
              ? "var(--text-dim)"
              : (props.activeColor ?? "var(--text-muted)");
        }}
      >
        {props.children}
      </button>
    );

    const items: React.ReactNode[] = [
      iconBtn("history", {
        onClick: handleViewFullHistory,
        disabled: !selectedSession,
        title: selectedSession ? translate("history.full") : translate("history.unsaved"),
        ariaLabel: translate("history.full"),
        children: (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l3 2" />
          </svg>
        ),
      }),
      renderSessionTitleActions(false),
      iconBtn("agents", {
        ref: agentsButtonRef,
        panelKey: "agents",
        onClick: () => toggleTopPanel("agents"),
        disabled: !activeSessionFamily,
        title: agentsButtonLabel,
        ariaLabel: agentsButtonLabel,
        pressed: activeTopPanel === "agents",
        children: (
          <>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="5" y="7" width="14" height="11" rx="2" /><path d="M9 11h.01M15 11h.01M9 15h6M12 7V4M10 4h4" />
            </svg>
            {agentsBadge && agentsBadge.count > 0 && renderAgentsBadge(agentsBadge, true)}
          </>
        ),
      }),
      ...(sessionHasBranches ? [iconBtn("branches", {
        panelKey: "branches",
        onClick: () => toggleTopPanel("branches"),
        title: translate("i18n.branches"),
        ariaLabel: translate("i18n.branches"),
        pressed: activeTopPanel === "branches",
        children: (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ color: branchTree.length > 0 ? "var(--accent)" : undefined }} aria-hidden="true">
            <line x1="6" y1="3" x2="6" y2="15" /><circle cx="18" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M18 9a9 9 0 0 1-9 9" />
          </svg>
        ),
      })] : []),
      iconBtn("system", {
        ref: systemBtnRef,
        panelKey: "system",
        onClick: () => handleSystemInfoToggle("system"),
        title: translate("system.prompt"),
        ariaLabel: translate("system.prompt"),
        pressed: activeTopPanel === "system",
        children: (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ color: systemPrompt ? "var(--accent)" : undefined }} aria-hidden="true">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="8" y1="13" x2="16" y2="13" /><line x1="8" y1="17" x2="13" y2="17" />
          </svg>
        ),
      }),
      iconBtn("tools", {
        panelKey: "tools",
        onClick: () => handleSystemInfoToggle("tools"),
        title: translate("tools.title"),
        ariaLabel: translate("tools.title"),
        pressed: activeTopPanel === "tools",
        children: (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ color: systemTools?.some((tool) => tool.active) ? "var(--accent)" : undefined }} aria-hidden="true">
            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z" />
          </svg>
        ),
      }),
      iconBtn("debug", {
        panelKey: "debug",
        onClick: () => toggleTopPanel("debug"),
        title: translate("debug.title"),
        ariaLabel: translate("debug.title"),
        pressed: activeTopPanel === "debug",
        children: (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ color: activeTopPanel === "debug" ? "var(--accent)" : undefined }} aria-hidden="true">
            <path d="M8 2l1.9 1.9M16 2l-1.9 1.9M9 7.1v-1a3 3 0 0 1 6 0v1" /><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6zM12 20v-9" /><path d="M6.5 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M21 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4" />
          </svg>
        ),
      }),
      iconBtn("sound", {
        onClick: onSoundToggle,
        title: soundEnabled ? translate("chat.disableSound") : translate("chat.enableSound"),
        ariaLabel: soundEnabled ? translate("chat.disableSound") : translate("chat.enableSound"),
        pressed: soundEnabled,
        activeColor: soundEnabled ? undefined : "var(--text-dim)",
        children: soundEnabled ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
          </svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.55 }} aria-hidden="true">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            <line x1="23" y1="9" x2="17" y2="15" />
            <line x1="17" y1="9" x2="23" y2="15" />
          </svg>
        ),
      }),
    ];

    return items.flatMap((item, index) => (
      index < items.length - 1
        ? [item, <span key={`div-${index}`} className="extension-bottom-bar-divider" aria-hidden="true" />]
        : [item]
    ));
  };

  return { renderBottomBarActions };
}

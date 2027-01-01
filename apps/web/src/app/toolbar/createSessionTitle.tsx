import { sessionRowTitle } from "@pi-web-desktop/session-content/session-title";
import { TOP_BAR_ICON_BUTTON_SIZE } from "../layout/dimensions";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useTopPanels } from "../panels/useTopPanels";
import type { useLayoutActions } from "../layout/useLayoutActions";
import type { useChatContext } from "../layout/useChatContext";

export function createSessionTitle({ initialization, selection, layout, panels, layoutActions, chatContextState }: {
  initialization: ReturnType<typeof useAppInitialization>;
  selection: ReturnType<typeof useSessionSelection>;
  layout: ReturnType<typeof usePanelLayout>;
  panels: ReturnType<typeof useTopPanels>;
  layoutActions: ReturnType<typeof useLayoutActions>;
  chatContextState: ReturnType<typeof useChatContext>;
}) {
  const { translate, isMobile, isNarrowMobile } = initialization;
  const { selectedSession } = selection;
  const { sidebarOpen, panelVisible, mobileToolbarMoreOpen } = layout;
  const { activeTopPanel, toggleTopPanel } = panels;
  const { handleRightPanelToggle } = layoutActions;
  const { showChat } = chatContextState;

  // The session's title in the bar's free space, right of the chat's actions: with the
  // sidebar hidden its row is off screen, so this is the only place the chat is named.
  // Desktop only (a phone's bar has no room to spare), and only while a session shows.
  // It grows into what the Debug button's auto margin would take. The outer span owns
  // the room and can shrink to nothing; the inner one carries the padding and the
  // ellipsis, so a bar too narrow for any text costs the cells after it nothing.
  const renderTopBarSessionTitle = () => {
    if (isMobile || sidebarOpen || !selectedSession) return null;
    const title = sessionRowTitle(selectedSession);
    return (
      <span style={{ flex: 1, minWidth: 0, alignSelf: "stretch", display: "flex", alignItems: "center", overflow: "hidden" }}>
        <span
          className="top-bar-session-title"
          title={title}
          style={{
            minWidth: 0,
            padding: "0 12px",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            fontSize: "calc(13px + var(--ui-font-size-offset, 0px))",
            fontWeight: 600,
            color: "var(--text)",
          }}
        >
          {title}
        </span>
      </span>
    );
  };

  // Icon only, right of the chat's actions; on a desktop it takes the bar's free space, so it
  // sits left of the session stats. It only opens or closes its panel: nothing is loaded here.
  const renderDebugButton = (mobile: boolean) => {
    if (!showChat) return null;
    const open = activeTopPanel === "debug";
    return (
      <button
        type="button"
        data-top-panel-button="debug"
        onClick={() => toggleTopPanel("debug", mobile)}
        title={translate("debug.title")}
        aria-label={translate("debug.title")}
        aria-pressed={open}
        style={{
          marginLeft: mobile ? 0 : "auto",
          display: "flex", alignItems: "center", justifyContent: "center",
          width: TOP_BAR_ICON_BUTTON_SIZE, height: "100%", padding: 0,
          background: open ? "var(--bg-selected)" : "none",
          border: "none",
          borderTop: open ? "2px solid var(--accent)" : "2px solid transparent",
          ...(mobile ? { borderRight: "1px solid var(--border)" } : { borderLeft: "1px solid var(--border)" }),
          color: open ? "var(--text)" : "var(--text-muted)",
          cursor: "pointer", flexShrink: 0,
        }}
        onMouseEnter={(event) => {
          event.currentTarget.style.color = "var(--text)";
        }}
        onMouseLeave={(event) => {
          event.currentTarget.style.color = open ? "var(--text)" : "var(--text-muted)";
        }}
        data-mobile-toolbar-action={mobile ? "debug" : undefined}
      >
        <svg width={mobile ? 16 : 13} height={mobile ? 16 : 13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: open ? "var(--accent)" : "var(--text-dim)", flexShrink: 0 }} aria-hidden="true">
          <path d="M8 2l1.9 1.9M16 2l-1.9 1.9M9 7.1v-1a3 3 0 0 1 6 0v1" />
          <path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6zM12 20v-9" />
          <path d="M6.5 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M21 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4" />
        </svg>
      </button>
    );
  };

  const renderMainFileToggle = (mobile: boolean) => {
    const covered = mobile && isNarrowMobile && mobileToolbarMoreOpen;
    return (
      <button
        type="button"
        onClick={handleRightPanelToggle}
        disabled={covered}
        tabIndex={covered ? -1 : undefined}
        aria-controls="file-panel"
        aria-expanded={panelVisible}
        aria-hidden={covered ? true : undefined}
        title={panelVisible ? translate("files.hidePanel") : translate("files.showPanel")}
        aria-label={panelVisible ? translate("files.hidePanel") : translate("files.showPanel")}
        data-mobile-toolbar-file={mobile ? "true" : undefined}
        style={{
          // With a chat the Debug button is right-aligned instead (renderDebugButton).
          marginLeft: !mobile && !showChat ? "auto" : 0,
          display: "flex", alignItems: "center", justifyContent: "center",
          width: TOP_BAR_ICON_BUTTON_SIZE, height: TOP_BAR_ICON_BUTTON_SIZE, padding: 0,
          visibility: covered ? "hidden" : "visible",
          pointerEvents: covered ? "none" : "auto",
          background: panelVisible ? "var(--bg-selected)" : "none",
          border: "none", borderLeft: "1px solid var(--border)",
          color: panelVisible ? "var(--text)" : "var(--text-muted)",
          cursor: "pointer", flexShrink: 0,
        }}
        onMouseEnter={(event) => { if (!covered) event.currentTarget.style.color = "var(--text)"; }}
        onMouseLeave={(event) => { event.currentTarget.style.color = panelVisible ? "var(--text)" : "var(--text-muted)"; }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" /><line x1="15" y1="3" x2="15" y2="21" />
        </svg>
      </button>
    );
  };

  return { renderTopBarSessionTitle, renderDebugButton, renderMainFileToggle };
}

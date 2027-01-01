import { TOP_BAR_ICON_BUTTON_SIZE } from "../layout/dimensions";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useToolbarFeed } from "./useToolbarFeed";
import type { useLayoutActions } from "../layout/useLayoutActions";
import type { useChatContext } from "../layout/useChatContext";

export function createMinimapToggle({ initialization, layout, toolbar, layoutActions, chatContextState }: {
  initialization: ReturnType<typeof useAppInitialization>;
  layout: ReturnType<typeof usePanelLayout>;
  toolbar: ReturnType<typeof useToolbarFeed>;
  layoutActions: ReturnType<typeof useLayoutActions>;
  chatContextState: ReturnType<typeof useChatContext>;
}) {
  const { translate, isNarrowMobile } = initialization;
  const { mobileToolbarMoreOpen, mobileMinimapOpen } = layout;
  const { hasTurns } = toolbar;
  const { handleMinimapToggle } = layoutActions;
  const { showChat } = chatContextState;

  // On a phone the minimap opens a full-screen list, next to the file panel toggle.
  const renderMinimapToggle = (mobile: boolean) => {
    if (!mobile) return null;
    const covered = isNarrowMobile && mobileToolbarMoreOpen;
    const unavailable = !showChat || !hasTurns;
    const disabled = covered || unavailable;
    return (
      <button
        type="button"
        onClick={handleMinimapToggle}
        disabled={disabled}
        tabIndex={covered ? -1 : undefined}
        aria-controls="chat-minimap-panel"
        aria-expanded={mobileMinimapOpen}
        aria-hidden={covered ? true : undefined}
        title={translate("chatMinimap.open")}
        aria-label={translate("chatMinimap.open")}
        data-mobile-toolbar-minimap="true"
        style={{
          display: "flex", alignItems: "center", justifyContent: "center",
          width: TOP_BAR_ICON_BUTTON_SIZE, height: TOP_BAR_ICON_BUTTON_SIZE, padding: 0,
          visibility: covered ? "hidden" : "visible",
          pointerEvents: covered ? "none" : "auto",
          background: mobileMinimapOpen ? "var(--bg-selected)" : "none",
          border: "none", borderLeft: "1px solid var(--border)",
          color: unavailable ? "var(--text-dim)" : mobileMinimapOpen ? "var(--text)" : "var(--text-muted)",
          opacity: unavailable ? 0.45 : 1,
          cursor: disabled ? "not-allowed" : "pointer", flexShrink: 0,
        }}
        onMouseEnter={(event) => {
          if (!disabled) event.currentTarget.style.color = "var(--text)";
        }}
        onMouseLeave={(event) => {
          event.currentTarget.style.color = unavailable ? "var(--text-dim)" : mobileMinimapOpen ? "var(--text)" : "var(--text-muted)";
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="4" cy="7" r="1" fill="currentColor" stroke="none" />
          <circle cx="4" cy="12" r="1" fill="currentColor" stroke="none" />
          <circle cx="4" cy="17" r="1" fill="currentColor" stroke="none" />
          <path d="M8 7h12M8 12h12M8 17h12" />
        </svg>
      </button>
    );
  };

  return { renderMinimapToggle };
}

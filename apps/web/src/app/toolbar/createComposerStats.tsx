import { formatCompactCount } from "@web/sessions/history/session-stats-format";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useToolbarFeed } from "./useToolbarFeed";
import type { useTopPanels } from "../panels/useTopPanels";
import type { useChatContext } from "../layout/useChatContext";

export function createComposerStats({ initialization, toolbar, panels, chatContextState }: {
  initialization: ReturnType<typeof useAppInitialization>;
  toolbar: ReturnType<typeof useToolbarFeed>;
  panels: ReturnType<typeof useTopPanels>;
  chatContextState: ReturnType<typeof useChatContext>;
}) {
  const { locale, translate } = initialization;
  const { sessionStats, contextUsage } = toolbar;
  const { activeTopPanel, toggleTopPanel } = panels;
  const { showChat } = chatContextState;

  const renderComposerSessionStats = () => {
    if (!showChat || (!sessionStats && !contextUsage)) return null;
    const tokens = sessionStats?.tokens;

    let contextColor = "var(--text-muted)";
    let contextText: string | null = null;
    if (contextUsage?.contextWindow) {
      const percent = contextUsage.percent;
      if (percent !== null && percent > 90) contextColor = "var(--danger)";
      else if (percent !== null && percent > 70) contextColor = "var(--warning)";
      contextText = percent !== null
        ? `${percent.toFixed(0)}% / ${formatCompactCount(contextUsage.contextWindow)}`
        : `? / ${formatCompactCount(contextUsage.contextWindow)}`;
    }
    if (!contextText) return null;

    const tooltipParts: string[] = [];
    if (tokens) {
      tooltipParts.push(`${translate("session.input")}: ${tokens.input.toLocaleString(locale)}`);
      tooltipParts.push(`${translate("session.output")}: ${tokens.output.toLocaleString(locale)}`);
      tooltipParts.push(`${translate("session.cacheRead")}: ${tokens.cacheRead.toLocaleString(locale)}`);
      tooltipParts.push(`${translate("session.cacheWrite")}: ${tokens.cacheWrite.toLocaleString(locale)}`);
    }
    if (contextUsage?.contextWindow) {
      const percent = contextUsage.percent;
      tooltipParts.push(`${translate("session.context")}: ${percent !== null ? `${percent.toFixed(1)}%` : "?"} / ${contextUsage.contextWindow.toLocaleString(locale)}`);
    }
    const active = activeTopPanel === "session";
    return (
      <button
        type="button"
        data-top-panel-button="session"
        onClick={() => toggleTopPanel("session")}
        title={tooltipParts.join("  |  ") || translate("session.title")}
        aria-label={translate("session.title")}
        aria-pressed={active}
        className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[8px] px-2 py-1 font-mono whitespace-nowrap transition-colors hover:bg-bg-hover"
        style={{
          height: 28,
          border: "none",
          background: active ? "var(--bg-selected)" : "transparent",
          fontSize: "calc(11px + var(--ui-font-size-offset, 0px))",
          lineHeight: "14px",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: contextColor }}>
          <svg width="12" height="12" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M1 9 L1 5 Q1 1 5 1 Q9 1 9 5 L9 9" /><line x1="1" y1="9" x2="9" y2="9" />
          </svg>
          {contextText}
        </span>
      </button>
    );
  };

  return { renderComposerSessionStats };
}

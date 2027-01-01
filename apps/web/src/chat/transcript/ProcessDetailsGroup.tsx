import type { Translate } from "@pi-web-desktop/i18n/types";
import { Fragment, useLayoutEffect, useState, type CSSProperties, type ReactNode } from "react";
import { formatTurnDuration } from "@web/sessions/stream/turn-duration";
import { useFoldInPlace } from "@/hooks/useFoldInPlace";
import type { CacheMissSummary } from "@pi-web-desktop/contracts/transcript-notices";
import { cacheMissSummaryText, TRANSCRIPT_NOTICE_WARNING_COLOR } from "@web/chat/notices/TranscriptNotices";

export function ProcessDetailsGroup({ messageCount, toolCallCount, durationMs, cost, cacheMisses, defaultExpanded = false, reveal = false, children, t }: { messageCount: number; toolCallCount: number; durationMs?: number; cost?: number; cacheMisses?: CacheMissSummary; defaultExpanded?: boolean; reveal?: boolean; children: ReactNode; t: Translate }) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  // Open, the header sticks to the top of the transcript, so a long turn folds from
  // wherever the reading is (#2113).
  const { ref: headerRef, holdPlace } = useFoldInPlace<HTMLDivElement>(expanded);
  useLayoutEffect(() => {
    if (reveal) setExpanded(true);
  }, [reveal]);
  // The chevron already says this folds; the words stay in the accessible name.
  const parts = [`${messageCount} ${t(messageCount === 1 ? "chat.message" : "chat.messages")}`];
  if (toolCallCount > 0) parts.push(`${toolCallCount} ${t(toolCallCount === 1 ? "chat.toolCall" : "chat.toolCalls")}`);
  if (durationMs !== undefined) parts.push(t("chat.turnDuration", { time: formatTurnDuration(durationMs) }));
  // Folded, the cost of the steps inside is added up here (#1768); open, each shows under its step.
  if (cost !== undefined && !(expanded || reveal)) parts.push(`$${cost.toFixed(4)}`);
  // Folded, the cache misses inside are added up here (#1265); open, each shows under its step.
  const cacheMissText = cacheMisses && !(expanded || reveal) ? cacheMissSummaryText(t, cacheMisses) : undefined;

  return (
    <div data-process-details="" style={{ marginBottom: 14 }}>
      <div
        ref={headerRef}
        data-process-header=""
        // A sticky box stops at its scroller's padding edge: the negative top undoes the
        // transcript's `pt-4`, so no strip of the steps shows above the stuck header.
        style={expanded || reveal ? { position: "sticky", top: "calc(var(--spacing) * -4)", zIndex: 3, background: "var(--bg)" } : undefined}
      >
        <button
          type="button"
          aria-expanded={expanded || reveal}
          aria-label={[t("chat.processDetails"), ...parts, ...(cacheMissText ? [cacheMissText] : [])].join(" · ")}
          onClick={() => {
            if (expanded) holdPlace();
            setExpanded((v) => !v);
          }}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            width: "auto",
            maxWidth: "100%",
            minHeight: 24,
            padding: "2px 0",
            border: "none",
            background: "transparent",
            color: "var(--text-muted)",
            cursor: "pointer",
            fontSize: 12,
            textAlign: "left",
          }}
          title={expanded ? t("chat.collapseProcess") : t("chat.expandProcess")}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, transform: expanded ? "rotate(90deg)" : "none", transition: "transform 0.15s" }}>
            <polyline points="4 2.5 7.5 6 4 9.5" />
          </svg>
          <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {/* Each part keeps its own direction: in Arabic a count would otherwise land beside the cost. */}
            {parts.map((part, index) => <Fragment key={index}>{index > 0 && " · "}<bdi>{part}</bdi></Fragment>)}
            {cacheMissText && <span style={{ color: TRANSCRIPT_NOTICE_WARNING_COLOR }}>{` · ${cacheMissText}`}</span>}
          </span>
        </button>
      </div>
      {(expanded || reveal) && (
        // A code fence's header, or an open card's, stops under this group's, 24px tall.
        <div style={{ marginTop: 8, "--stuck-top": "calc(24px - var(--spacing) * 4)", "--card-stuck-top": "calc(24px - var(--spacing) * 4)" } as CSSProperties}>
          {children}
        </div>
      )}
    </div>
  );
}

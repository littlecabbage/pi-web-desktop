import type { Props } from "./composer-types";
import type { useComposerControls } from "./useComposerControls";

function QueuedMessageRow({ kind, text }: { kind: "steer" | "follow-up"; text: string }) {
  return (
    <div
      title={text}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "3px 10px",
        fontSize: 12,
        color: "var(--text-muted)",
        minWidth: 0,
      }}
    >
      <span
        style={{
          flexShrink: 0,
          fontSize: 10,
          fontFamily: "var(--font-mono)",
          padding: "1px 7px",
          borderRadius: 999,
          border: `1px solid ${kind === "steer" ? "color-mix(in srgb, var(--accent) 45%, transparent)" : "var(--border)"}`,
          color: kind === "steer" ? "var(--accent)" : "var(--text-dim)",
        }}
      >
        {kind}
      </span>
      <span dir="auto" style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{text}</span>
    </div>
  );
}

export function ComposerQueue({ props, controls }: {
  props: Props;
  controls: ReturnType<typeof useComposerControls>;
}) {
  const { queuedMessages, onRecallQueue } = props;
  const { t } = controls;
  return (
    <>
      {/* Queued steering / follow-up messages (delivered by pi on upcoming turns) */}
      {((queuedMessages?.steering.length ?? 0) + (queuedMessages?.followUp.length ?? 0)) > 0 && (
        <div style={{
          display: "flex",
          flexDirection: "column",
          minHeight: 72, // the header and one whole row
          marginBottom: 8,
          border: "1px solid var(--border)",
          borderRadius: 6,
          background: "var(--bg-panel)",
          padding: "5px 0",
        }}>
          <div style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            padding: "2px 8px 4px 10px",
          }}>
            <span style={{
              fontSize: 10,
              fontFamily: "var(--font-mono)",
              color: "var(--text-dim)",
              textTransform: "uppercase",
              letterSpacing: 0.4,
            }}>
              {t("chat.queued", { count: (queuedMessages?.steering.length ?? 0) + (queuedMessages?.followUp.length ?? 0) })}
            </span>
            {onRecallQueue && (
              <button
                onClick={onRecallQueue}
                 title={t("chat.recallTitle")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "4px 12px",
                  fontSize: 12,
                  color: "var(--text)",
                  background: "transparent",
                  border: "1px solid var(--border)",
                  borderRadius: 7,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "var(--bg-hover)";
                  e.currentTarget.style.borderColor = "color-mix(in srgb, var(--accent) 45%, var(--border))";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "transparent";
                  e.currentTarget.style.borderColor = "var(--border)";
                }}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 14 4 9 9 4" />
                  <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
                </svg>
                 {t("chat.recall")}
              </button>
            )}
          </div>
          {/* Only the rows scroll: a long queue must not push the input and its buttons off screen (#1428). */}
          <div style={{
            maxHeight: "min(180px, calc(var(--app-viewport-height, 100dvh) * 0.25))",
            overflowY: "auto",
            overscrollBehavior: "contain",
          }}>
            {queuedMessages?.steering.map((text, i) => (
              <QueuedMessageRow key={`steer-${i}`} kind="steer" text={text} />
            ))}
            {queuedMessages?.followUp.map((text, i) => (
              <QueuedMessageRow key={`followup-${i}`} kind="follow-up" text={text} />
            ))}
          </div>
        </div>
      )}
    </>
  );
}

import { formatShortRelativeTime } from "@pi-web-desktop/i18n/format";
import type { Props } from "../composer-types";
import type { useComposerControls } from "../useComposerControls";
import type { useCompletionState } from "../useCompletionState";
import type { useMentionCompletion } from "../useMentionCompletion";

export function SessionMentionMenu({ props, controls, completion, mentions }: {
  props: Props;
  controls: ReturnType<typeof useComposerControls>;
  completion: ReturnType<typeof useCompletionState>;
  mentions: ReturnType<typeof useMentionCompletion>;
}) {
  const { extensionUiOpen = false } = props;
  const { t, locale } = controls;
  const { hashQuery, hashMenuMaxHeight, hashSessions, hashLoading, hashMenuRef, hashItemRefs } = completion;
  const { hashMatches, hashActiveIndex, setHashActiveIndex, hashMenuOpen, applyHashCompletion } = mentions;
  return (
    <>
      {hashMenuOpen && hashQuery !== null && !extensionUiOpen && (() => {
        const loading = hashLoading && hashSessions === null;
        const matchCountLabel = hashMatches.length === 1 ? t("chat.match") : t("chat.matches", { count: hashMatches.length });
        return (
          <div
            ref={hashMenuRef}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: "calc(100% + 8px)",
              zIndex: 120,
              background: "var(--bg)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              boxShadow: "0 -6px 20px rgba(0,0,0,0.12)",
              overflow: "hidden",
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              maxHeight: hashMenuMaxHeight === null
                ? "min(48vh, 400px)"
                : `min(48vh, 400px, ${hashMenuMaxHeight}px)`,
            }}
          >
            <div
              style={{
                padding: "8px 10px",
                borderBottom: "1px solid var(--border)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                fontSize: 11,
                color: "var(--text-dim)",
                flexShrink: 0,
              }}
            >
              <span>
                {loading
                  ? t("chat.loadingSessions")
                  : t("chat.sessions", { label: matchCountLabel })}
              </span>
              <span style={{ fontFamily: "var(--font-mono)" }}>{t("chat.tabEnter")}</span>
            </div>
            <div style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", padding: 4 }}>
              {!loading && hashMatches.length === 0 ? (
                <div style={{ padding: "6px 8px", fontSize: 12, color: "var(--text-dim)" }}>
                  {t("chat.noMatchingSessions")}
                </div>
              ) : (
                hashMatches.map((session, index) => {
                  const active = index === hashActiveIndex;
                  const title = session.name || session.firstMessage || session.id;
                  const cwdBase = session.cwd.split(/[\\/]/).pop() || session.cwd;
                  return (
                    <button
                      key={session.id}
                      ref={(node) => {
                        hashItemRefs.current[index] = node;
                      }}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        void applyHashCompletion(session);
                      }}
                      onMouseEnter={() => setHashActiveIndex(index)}
                      style={{
                        width: "100%",
                        display: "flex",
                        flexDirection: "column",
                        gap: 2,
                        padding: "6px 8px",
                        border: "none",
                        borderRadius: 6,
                        background: active ? "var(--bg-selected)" : "none",
                        color: "var(--text)",
                        cursor: "pointer",
                        textAlign: "left",
                        fontSize: 12.5,
                      }}
                    >
                      <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {title}
                      </span>
                      <span style={{
                        minWidth: 0,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        fontSize: 11,
                        color: "var(--text-dim)",
                        fontFamily: "var(--font-mono)",
                      }}>
                        {cwdBase} · {formatShortRelativeTime(session.modified, locale)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        );
      })()}
    </>
  );
}

import { DismissButton } from "@pi-web-desktop/ui/DismissButton";
import type { Props } from "./composer-types";
import type { useComposerControls } from "./useComposerControls";
import type { useComposerToolbar } from "./useComposerToolbar";

export function RunNotices({ props, controls, toolbar }: {
  props: Props;
  controls: ReturnType<typeof useComposerControls>;
  toolbar: ReturnType<typeof useComposerToolbar>;
}) {
  const { compactError, onDismissCompactError, retryInfo } = props;
  const { t } = controls;
  const { compactResultText } = toolbar;
  return (
    <>
      {/* Retry banner */}
      {retryInfo && (
        <div style={{
          marginBottom: 8, padding: "5px 10px",
          background: "rgba(234,179,8,0.08)", border: "1px solid rgba(234,179,8,0.25)",
          borderRadius: 6, fontSize: 12, color: "rgba(180,130,0,0.9)",
          display: "flex", alignItems: "center", gap: 6,
        }}>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
            <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
            <path d="M3 3v5h5" />
          </svg>
           {t("chat.retrying", { attempt: retryInfo.attempt, max: retryInfo.maxAttempts })}{retryInfo.errorMessage && <span style={{ opacity: 0.7, marginLeft: 4 }}>— {retryInfo.errorMessage}</span>}
        </div>
      )}
      {compactResultText && (
        <div style={{
          marginBottom: 8, padding: "5px 10px",
          background: "rgba(16,185,129,0.08)", border: "1px solid rgba(16,185,129,0.24)",
          borderRadius: 6, fontSize: 12, color: "rgba(5,150,105,0.95)",
          display: "flex", alignItems: "center", gap: 6,
        }}>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
            <polyline points="20 6 9 17 4 12" />
          </svg>
          {compactResultText}
        </div>
      )}
      {compactError && (
        <div
          role="alert"
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 6,
            marginBottom: 8,
            padding: onDismissCompactError ? "3px 3px 3px 10px" : "7px 10px",
            background: "rgba(239,68,68,0.07)",
            border: "1px solid rgba(239,68,68,0.3)",
            borderRadius: 6,
            color: "var(--danger)",
            fontFamily: "var(--font-mono)",
            fontSize: 12,
            lineHeight: 1.5,
          }}
        >
          <span style={{ minWidth: 0, flex: 1, padding: onDismissCompactError ? "4px 0" : 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{compactError}</span>
          {onDismissCompactError && <DismissButton onClick={onDismissCompactError} title={t("chat.dismissCompactError")} />}
        </div>
      )}
    </>
  );
}

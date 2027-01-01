import type { SessionTitleActionProps } from "@pi-web-desktop/component-sdk/web";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { useTitleGeneration } from "./useTitleGeneration";
import { useRequestTitle } from "./client";

export function SessionTitleAction(props: SessionTitleActionProps & { signal: AbortSignal }) {
  const { mobile, saved, hasMessages } = props;
  const { t: translate } = useI18n();
  const { autoNameStatus, disabled, generate } = useTitleGeneration(props, useRequestTitle());
  const isSuccess = autoNameStatus.kind === "success";
  const isError = autoNameStatus.kind === "error";
  const label = autoNameStatus.kind === "naming"
    ? translate("title.generating")
    : isSuccess
      ? translate("title.updated")
      : isError
        ? translate("title.failed")
        : translate("title.generate");
  const title = !saved
    ? translate("title.unsaved")
    : !hasMessages
      ? translate("title.noMessages")
      : isError
        ? autoNameStatus.message
        : translate("title.generateSession");

  return (
    <button
      type="button"
      onClick={() => void generate()}
      disabled={disabled}
      title={title}
      aria-label={label}
      style={{
        display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
        width: mobile ? "var(--top-bar-height)" : 32,
        height: mobile ? "100%" : 28, padding: 0,
        background: "none", border: "none",
        borderRadius: mobile ? 0 : 6,
        borderTop: mobile ? "2px solid transparent" : undefined,
        borderRight: mobile ? "1px solid var(--border)" : undefined,
        color: isError ? "var(--danger)" : isSuccess ? "var(--accent)" : disabled ? "var(--text-dim)" : "var(--text-muted)",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled && autoNameStatus.kind !== "naming" ? 0.45 : 1,
        flexShrink: 0, fontSize: 11, whiteSpace: "nowrap",
      }}
      onMouseEnter={(event) => {
        if (disabled) return;
        event.currentTarget.style.color = isError ? "var(--danger)" : "var(--text)";
        event.currentTarget.style.background = "var(--bg-hover)";
      }}
      onMouseLeave={(event) => {
        event.currentTarget.style.color = isError ? "var(--danger)" : isSuccess ? "var(--accent)" : disabled ? "var(--text-dim)" : "var(--text-muted)";
        event.currentTarget.style.background = "none";
      }}
      data-mobile-toolbar-action={mobile ? "name" : undefined}
    >
      {autoNameStatus.kind === "naming" ? (
        <svg className="animate-spin" width={mobile ? 16 : 14} height={mobile ? 16 : 14} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" opacity="0.25" />
          <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      ) : isSuccess ? (
        <svg width={mobile ? 16 : 14} height={mobile ? 16 : 14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      ) : (
        <svg width={mobile ? 16 : 14} height={mobile ? 16 : 14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m15 4 5 5L7 22l-5-5Z" />
          <path d="m14 5 5 5" />
          <path d="M6 4V2M5 3H3M19 19v3M17.5 20.5h3" />
        </svg>
      )}
    </button>
  );
}

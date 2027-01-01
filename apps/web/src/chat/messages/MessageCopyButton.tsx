import { useState } from "react";
import { copyText } from "@web/platform/clipboard";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";

export const MESSAGE_ACTION_STYLE: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 4,
  padding: "3px 8px", height: 22,
  background: "none", border: "none",
  borderRadius: 5,
  color: "var(--text-dim)",
  cursor: "pointer",
  fontSize: 11, fontWeight: 400,
  whiteSpace: "nowrap",
  // A selection that runs past the message leaves the label out (#2334).
  userSelect: "none",
  WebkitUserSelect: "none",
};

/** A message's Copy action, the same on user, assistant and extension messages. */
export function MessageCopyButton({ text, visible = true }: { text: string; visible?: boolean }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const copy = () => {
    // A refused copy is silent: no "Copied", and the rejection is handled
    // so it never surfaces as an unhandled one (apps/web/src/platform/clipboard.ts).
    copyText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }, () => {});
  };
  return (
    <button
      type="button"
      onClick={copy}
      title={t("i18n.copyMessage")}
      style={{
        ...MESSAGE_ACTION_STYLE,
        color: copied ? "var(--accent)" : "var(--text-dim)",
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? "auto" : "none",
        transition: "opacity 0.12s",
      }}
      onMouseEnter={(e) => { if (!copied) e.currentTarget.style.color = "var(--accent)"; }}
      onMouseLeave={(e) => { if (!copied) e.currentTarget.style.color = "var(--text-dim)"; }}
    >
      {copied ? (
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      ) : (
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      )}
      <span className="message-action-label">{copied ? t("i18n.copied") : t("i18n.copy")}</span>
    </button>
  );
}

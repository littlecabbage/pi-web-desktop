import { useI18n } from "@pi-web-desktop/component-sdk/i18n";

// The reply being streamed: the one part of the chat a chunk re-renders.
export function SideChatDivider({ hasInherited, expanded, onToggle }: {
  hasInherited: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  return (
    // Bottom margin only: the row above keeps its own gap (useSkipOffscreenRows).
    <div role="separator" className="mb-4 flex items-center gap-3 text-xs" style={{ color: "var(--text-dim)" }}>
      <span className="h-px flex-1" style={{ background: "var(--border)" }} />
      {hasInherited ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-transparent px-2 py-0.5 text-xs transition-colors hover:border-[var(--border)] hover:text-[var(--text)]"
          style={{ color: "var(--text-dim)", background: "transparent" }}
        >
          <span aria-hidden="true">{expanded ? "▾" : "▸"}</span>
          <span>{expanded ? t("sideChat.hideInherited") : t("sideChat.showInherited")}</span>
        </button>
      ) : (
        <span>{t("sideChat.divider")}</span>
      )}
      <span className="h-px flex-1" style={{ background: "var(--border)" }} />
    </div>
  );
}

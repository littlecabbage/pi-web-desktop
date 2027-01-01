import { EntryLabelIcon } from "@pi-web-desktop/ui/EntryLabelIcon";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";

/** The labels on a message, above it on the side it sits on. */
export function EntryLabelMark({ labels, align }: { labels: readonly string[]; align: "start" | "end" }) {
  const { t } = useI18n();
  return (
    <div
      data-entry-label=""
      style={{ display: "flex", flexWrap: "wrap", gap: 4, justifyContent: align === "end" ? "flex-end" : "flex-start", margin: "0 0 4px", minWidth: 0 }}
    >
      {labels.map((label, index) => (
        <span
          key={index}
          title={t("chat.entryLabel", { label })}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            maxWidth: "100%",
            padding: "1px 8px",
            border: "1px solid color-mix(in srgb, var(--accent) 45%, transparent)",
            borderRadius: 999,
            background: "color-mix(in srgb, var(--accent) 10%, transparent)",
            color: "var(--accent)",
            fontSize: "calc(11px + var(--chat-font-size-offset, 0px))",
            lineHeight: 1.6,
          }}
        >
          <EntryLabelIcon size={11} />
          <span dir="auto" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
        </span>
      ))}
    </div>
  );
}

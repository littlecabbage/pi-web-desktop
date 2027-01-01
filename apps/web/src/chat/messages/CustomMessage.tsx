import { useState, type CSSProperties } from "react";
import { MarkdownBody } from "@web/content/markdown/MarkdownBody";
import { ImagePreview } from "@web/content/ImagePreview";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { useFoldInPlace } from "@/hooks/useFoldInPlace";
import { imageSrc } from "@pi-web-desktop/session-content/image-content";
import { sliceText } from "@pi-web-desktop/contracts/text-cut";
import type { FileLinkTarget } from "@web/content/file-links/file-links";
import type { CustomMessage } from "@pi-web-desktop/session-content/types";
import { formatTime, formatCustomType } from "./message-format";
import { MESSAGE_ACTION_STYLE, MessageCopyButton } from "./MessageCopyButton";
import { getMessageText, getMessageImages } from "./message-content";
import { safeJson } from "../tools/ToolFields";

/** A collapsed custom message's one-line preview: its first 300 units, never half an emoji. */
export function customMessagePreview(text: string): string {
  return sliceText(text, 0, 300).replace(/\s+/g, " ").trim();
}

export function CustomMessageView({ message, cwd, onOpenFile }: { message: CustomMessage; cwd?: string; onOpenFile?: (filePath: string, target?: FileLinkTarget) => void }) {
  const { t } = useI18n();
  // Expanded by default: pi's TUI always draws a displayed custom message in full.
  const [contentExpanded, setContentExpanded] = useState(true);
  const { ref: headerRef, holdPlace } = useFoldInPlace<HTMLDivElement>(contentExpanded);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const text = getMessageText(message.content);
  const images = getMessageImages(message.content);
  const hasDetails = message.details !== undefined;
  const detailsText = hasDetails ? safeJson(message.details) : "";
  const title = formatCustomType(message.customType);
  const time = formatTime(message.timestamp);
  const copyTarget = text || detailsText;

  return (
    <div
      style={{ marginBottom: 16 }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div
        data-transcript-card=""
        style={{
          border: "1px solid var(--border)",
          borderRadius: 8,
          overflow: "clip",
          background: "var(--bg)",
        }}
      >
        <div
          ref={headerRef}
          className={`transcript-card-header${contentExpanded ? " is-open" : ""}`}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "7px 10px",
            borderBottom: contentExpanded ? "1px solid var(--border)" : "none",
            background: "var(--bg-panel)",
            color: "var(--text-muted)",
            fontSize: 12,
          }}
        >
          <button
            type="button"
            onClick={() => {
              if (contentExpanded) holdPlace();
              setContentExpanded((v) => !v);
            }}
            aria-expanded={contentExpanded}
            title={contentExpanded ? t("i18n.collapse") : t("i18n.expand")}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              minWidth: 0,
              flex: 1,
              padding: 0,
              border: "none",
              background: "none",
              color: "inherit",
              cursor: "pointer",
              fontSize: "inherit",
              textAlign: "left",
            }}
          >
            <span style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 650, flexShrink: 0 }}>
              {title}
            </span>
            {!contentExpanded && text && (
              <span dir="auto" style={{ color: "var(--text-dim)", fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>
                {customMessagePreview(text)}
              </span>
            )}
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="var(--text-dim)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, marginLeft: "auto", transform: contentExpanded ? "rotate(180deg)" : "none", transition: "transform 0.15s" }}>
              <polyline points="2 3.5 5 6.5 8 3.5" />
            </svg>
          </button>
        </div>

        {contentExpanded && (
          <>
            {/* A fence's header stops under the card's, 31px tall. */}
            <div style={{ padding: "6px 9px", "--stuck-top": "calc(var(--card-stuck-top, calc(var(--spacing) * -4)) + 31px)" } as CSSProperties}>
              {images.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: text ? 8 : 0 }}>
                  {images.map((img, i) => {
                    const src = imageSrc(img);
                    if (!src) return null;
                    return (
                      <ImagePreview key={i} src={src}>
                        <img
                          src={src}
                          alt=""
                          style={{ maxWidth: 240, maxHeight: 240, borderRadius: 6, objectFit: "contain", display: "block", border: "1px solid var(--border)" }}
                        />
                      </ImagePreview>
                    );
                  })}
                </div>
              )}
              {text ? <MarkdownBody className="markdown-custom-message" keepTextLayout cwd={cwd} onOpenFile={onOpenFile}>{text}</MarkdownBody> : <span style={{ color: "var(--text-dim)", fontSize: 12 }}>{t("i18n.noMessage")}</span>}
            </div>

            {hasDetails && detailsExpanded && (
              <pre
                style={{
                  margin: 0,
                  padding: "9px 10px",
                  borderTop: "1px solid var(--border)",
                  background: "var(--bg)",
                  color: "var(--text-muted)",
                  fontSize: "calc(12px + var(--chat-font-size-offset, 0px))",
                  lineHeight: 1.5,
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                  maxHeight: 360,
                  overflow: "auto",
                  fontFamily: "var(--font-mono)",
                }}
              >
                {detailsText}
              </pre>
            )}
          </>
        )}
      </div>

      {/* The row under an assistant reply: Copy on hover, the time at the end. */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
        {copyTarget && <MessageCopyButton text={copyTarget} visible={hovered} />}
        {hasDetails && contentExpanded && (
          <button
            type="button"
            onClick={() => setDetailsExpanded((v) => !v)}
            aria-expanded={detailsExpanded}
            style={MESSAGE_ACTION_STYLE}
            onMouseEnter={(e) => { e.currentTarget.style.color = "var(--accent)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = "var(--text-dim)"; }}
          >
            {detailsExpanded ? t("i18n.hideDetails") : t("i18n.showDetails")}
          </button>
        )}
        {time && <span style={{ fontSize: 10, color: "var(--text-dim)", marginLeft: "auto", whiteSpace: "nowrap" }}>{time}</span>}
      </div>
    </div>
  );
}

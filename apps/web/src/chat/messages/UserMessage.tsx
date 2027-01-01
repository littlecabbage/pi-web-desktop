import { useState, useRef, useEffect, useMemo } from "react";
import { MarkdownBody } from "@web/content/markdown/MarkdownBody";
import { SessionReferenceBlock } from "./SessionReferenceBlock";
import { EXPANDABLE_TITLE_STYLE, ExpandableBlock } from "./ExpandableBlock";
import { splitSessionReferences } from "@pi-web-desktop/session-content/session-reference-block";
import { ImagePreview } from "@web/content/ImagePreview";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { imageSrc } from "@pi-web-desktop/session-content/image-content";
import { restoreHistoryUploads } from "@web/chat/composer/composer-images";
import type { FileLinkTarget } from "@web/content/file-links/file-links";
import { parseSkillExpansion, skillExpansionToCommand } from "@pi-web-desktop/session-content/slash-display";
import type { UserMessage, TextContent, ImageContent } from "@pi-web-desktop/session-content/types";
import { SafeMarkdownBody } from "./SafeMarkdownBody";
import { formatTime } from "./message-format";
import { MessageCopyButton } from "./MessageCopyButton";

// Cap the user's text so an abnormally long message does not push the
// conversation off screen (#419); overflow scrolls inside that text. The cap
// sits on each piece of text, not the bubble: a quoted session and an expanded
// skill cap themselves, and one scroll area inside another left two scrollbars.
const USER_TEXT_MAX_HEIGHT = 300;

export function replaceUserMessageText(message: UserMessage, text: string): UserMessage {
  if (typeof message.content === "string") return { ...message, content: text };

  const content: Array<TextContent | ImageContent> = [];
  let replaced = false;
  for (const block of message.content) {
    if (block.type !== "text") {
      content.push(block);
      continue;
    }
    if (!replaced) {
      content.push({ ...block, text });
      replaced = true;
    }
  }
  if (!replaced) content.unshift({ type: "text", text });
  return { ...message, content };
}

export function UserMessageView({ message, cwd, onOpenFile, entryId, onFork, forkEntryId, forking, onEditContent, onCancelEdit, isEditing }: {
  message: UserMessage;
  cwd?: string;
  onOpenFile?: (filePath: string, target?: FileLinkTarget) => void;
  entryId?: string;
  onFork?: (entryId: string, message: UserMessage) => void;
  forkEntryId?: string;
  forking?: boolean;
  onEditContent?: (message: UserMessage, entryId: string) => void;
  onCancelEdit?: () => void;
  isEditing?: boolean;
}) {
  const { t } = useI18n();
  const [hovered, setHovered] = useState(false);

  // Session files can hold `\r\n` or lone `\r` line endings (#680). Chrome renders
  // a lone `\r` as a space even in the pre-wrap raw-text view.
  // Copy uses this text too; the session file keeps the original endings.
  const content = (
    typeof message.content === "string"
      ? message.content
      : message.content
          .filter((b): b is TextContent => b.type === "text")
          .map((b) => b.text)
          .join("\n")
  ).replace(/\r\n?/g, "\n");

  // An invoked skill shows as its own collapsed block, as pi's TUI shows it;
  // the arguments after it are the user's own text.
  const skill = useMemo(() => parseSkillExpansion(content), [content]);
  // Copy and edit take it back as the command the user typed.
  const commandText = skill ? skillExpansionToCommand(content) : null;
  // A message that quoted other sessions carries their transcripts as
  // `<session-reference>` blocks (packages/session-content/src/session-reference.ts): each shows as one
  // collapsed line, so the conversation around it stays readable (#1716).
  const text = skill ? skill.args : content;
  const segments = useMemo(() => splitSessionReferences(text), [text]);

  const imageBlocks: ImageContent[] =
    typeof message.content === "string"
      ? []
      : message.content.filter((b): b is ImageContent => b.type === "image");

  const time = formatTime(message.timestamp);
  const canFork = !!forkEntryId && !!onFork;
  const copyTarget = commandText ?? content;
  const editTarget = commandText ? replaceUserMessageText(message, commandText) : message;

  const restoreRequest = useRef<AbortController | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreFailed, setRestoreFailed] = useState(false);
  useEffect(() => () => { restoreRequest.current?.abort(); }, [entryId, forkEntryId]);
  async function withUploads(action: (restored: UserMessage) => void) {
    if (!imageBlocks.some(img => "source" in img && typeof img.source.uploadBytes === "number")) return action(editTarget);
    if (restoreRequest.current) return;
    const controller = new AbortController();
    restoreRequest.current = controller;
    setRestoring(true);
    setRestoreFailed(false);
    try {
      const restored = await restoreHistoryUploads(editTarget, controller.signal);
      if (!controller.signal.aborted) action(restored);
    } catch {
      if (!controller.signal.aborted) setRestoreFailed(true);
    } finally {
      restoreRequest.current = null;
      setRestoring(false);
    }
  }

  const imageBlocksNode = imageBlocks.length > 0 && (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {imageBlocks.map((img, i) => {
        const src = imageSrc(img);
        if (!src) return null;
        return (
          <ImagePreview key={i} src={src}>
            <img
              src={src}
              loading="lazy"
              decoding="async"
              alt=""
              style={{ maxWidth: 240, maxHeight: 240, borderRadius: 6, objectFit: "contain", display: "block", border: "1px solid rgba(59,130,246,0.15)" }}
            />
          </ImagePreview>
        );
      })}
    </div>
  );
  const canEdit = !!entryId && !!onEditContent;
  const canCancelEdit = !!isEditing && !!onCancelEdit;

  return (
    <div
      style={{ marginBottom: 16, display: "flex", flexDirection: "column", alignItems: "flex-end" }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div style={{ display: "flex", alignItems: "flex-end", gap: 6, maxWidth: "85%" }}>
        <div
          style={{
            flex: 1,
            minWidth: 0,
            background: isEditing ? "color-mix(in srgb, var(--accent) 14%, var(--user-bg))" : "var(--user-bg)",
            border: isEditing ? "1px solid color-mix(in srgb, var(--accent) 62%, var(--user-bg))" : "1px solid var(--user-border, rgba(59,130,246,0.2))",
            boxShadow: isEditing ? "0 0 0 2px color-mix(in srgb, var(--accent) 16%, transparent)" : undefined,
            borderRadius: 18,
            padding: "10px 17px",
            fontSize: "calc(14px + var(--chat-font-size-offset, 0px))",
            lineHeight: 1.6,
            color: "var(--text)",
            wordBreak: "break-word",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
            {imageBlocksNode}
            {skill && (
              <ExpandableBlock
                label={t("chat.skillBlock")}
                title={<span dir="auto" style={{ ...EXPANDABLE_TITLE_STYLE, color: "var(--text)" }}>{skill.name}</span>}
              >
                <MarkdownBody className="markdown-user-message" keepLineBreaks cwd={cwd} onOpenFile={onOpenFile}>{skill.content}</MarkdownBody>
              </ExpandableBlock>
            )}
            {segments.map((segment, index) => (
              segment.kind === "reference"
                ? <SessionReferenceBlock key={`reference-${index}`} reference={segment} />
                : <SafeMarkdownBody key={`text-${index}`} className="markdown-user-message" maxHeight={USER_TEXT_MAX_HEIGHT} keepLineBreaks cwd={cwd} onOpenFile={onOpenFile}>{segment.text}</SafeMarkdownBody>
            ))}
          </div>
        </div>

      </div>

      {restoreFailed && <span role="alert">{t("files.imageLoadFailed")}</span>}
      {/* Bottom row: action buttons + timestamp */}
      {(time || canFork || canEdit || true) && (
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "flex-end",
          gap: 6, marginTop: 3,
        }}>
          <MessageCopyButton text={copyTarget} visible={hovered} />
          {(canFork || canEdit || canCancelEdit) && (
            <div style={{
              display: "flex", gap: 3,
              opacity: (hovered || forking || canCancelEdit) ? 1 : 0,
              pointerEvents: (hovered || forking || canCancelEdit) ? "auto" : "none",
              transition: "opacity 0.12s",
              userSelect: "none", WebkitUserSelect: "none",
            }}>
              {canEdit && !canCancelEdit && (
                <button
                  disabled={restoring}
                  onClick={() => void withUploads(restored => onEditContent!(restored, entryId!))}
                   title={t("i18n.editFromHereTitle")}
                  style={{
                    display: "flex", alignItems: "center", gap: 4,
                    padding: "3px 8px", height: 22,
                    background: "none", border: "none",
                    borderRadius: 5,
                    color: "var(--text-dim)",
                    cursor: "pointer",
                    fontSize: 11, fontWeight: 400,
                    whiteSpace: "nowrap",
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.color = "var(--accent)"; }}
                  onMouseLeave={(e) => { e.currentTarget.style.color = "var(--text-dim)"; }}
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="15 10 20 15 15 20" />
                    <path d="M4 4v7a4 4 0 0 0 4 4h12" />
                  </svg>
                   <span className="message-action-label">{t("i18n.editFromHere")}</span>
                </button>
              )}
              {canCancelEdit && (
                <button
                  type="button"
                  onClick={onCancelEdit}
                  title={t("i18n.cancel")}
                  aria-label={t("i18n.cancel")}
                  style={{
                    display: "flex", alignItems: "center", gap: 4,
                    padding: "3px 8px", height: 22,
                    background: "none", border: "none",
                    borderRadius: 5,
                    color: "var(--accent)",
                    cursor: "pointer",
                    fontSize: 11, fontWeight: 500,
                    whiteSpace: "nowrap",
                  }}
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                  <span className="message-action-label">{t("i18n.cancel")}</span>
                </button>
              )}
              {canFork && (
                <button
                  onClick={() => void withUploads(restored => onFork!(forkEntryId!, restored))}
                  disabled={forking || restoring}
                   title={forking ? t("i18n.creatingSession") : t("i18n.newSessionTitle")}
                  style={{
                    display: "flex", alignItems: "center", gap: 4,
                    padding: "3px 8px", height: 22,
                    background: "none", border: "none",
                    borderRadius: 5,
                    color: forking ? "var(--accent)" : "var(--text-dim)",
                    cursor: forking ? "not-allowed" : "pointer",
                    fontSize: 11, fontWeight: 400,
                    whiteSpace: "nowrap",
                  }}
                  onMouseEnter={(e) => { if (!forking) e.currentTarget.style.color = "var(--accent)"; }}
                  onMouseLeave={(e) => { if (!forking) e.currentTarget.style.color = "var(--text-dim)"; }}
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="6" y1="3" x2="6" y2="15" />
                    <circle cx="18" cy="6" r="3" />
                    <circle cx="6" cy="18" r="3" />
                    <path d="M18 9a9 9 0 0 1-9 9" />
                  </svg>
                   <span className="message-action-label">{forking ? t("i18n.creating") : t("i18n.newSession")}</span>
                </button>
              )}
            </div>
          )}
          {time && <span style={{ fontSize: 10, color: "var(--text-dim)" }}>{time}</span>}
        </div>
      )}
    </div>
  );
}

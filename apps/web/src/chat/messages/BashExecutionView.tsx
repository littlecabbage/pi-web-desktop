import { apiFetch as fetch, apiPath } from "@pi-web-desktop/component-sdk/client";
import { useState, type CSSProperties } from "react";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import type { ToolResultMessage, BashExecutionMessage, ToolCallContent } from "@pi-web-desktop/session-content/types";
import { ToolCallBlock } from "../tools/ToolCallBlock";

export function BashExecutionView({ message, sessionId }: { message: BashExecutionMessage; sessionId?: string }) {
  const { t } = useI18n();
  const [fullOutput, setFullOutput] = useState<string | null>(null);
  const [loadingFull, setLoadingFull] = useState(false);
  const [fullError, setFullError] = useState<string | null>(null);

  const isPending = !message.output && message.exitCode === undefined && !message.cancelled;
  const isError = message.cancelled || (message.exitCode !== undefined && message.exitCode !== 0);
  const fullOutputUrl = sessionId && message.fullOutputPath
    ? `/api/agent/${encodeURIComponent(sessionId)}/bash-output?path=${encodeURIComponent(message.fullOutputPath)}`
    : null;
  const fullShown = fullOutput !== null;
  const displayOutput = fullOutput ?? message.output;

  async function loadFullOutput() {
    if (!fullOutputUrl) return;
    setLoadingFull(true);
    setFullError(null);
    try {
      const res = await fetch(fullOutputUrl);
      const d = await res.json().catch(() => null) as { success?: boolean; data?: { output?: string } } | null;
      if (d?.success) {
        setFullOutput(d.data?.output ?? "");
      } else {
        // 413: past the inline limit, the download still streams it.
        setFullError(t(res.status === 413 ? "chat.fullOutputTooLarge" : "chat.fullOutputUnavailable"));
      }
    } catch {
      setFullError(t("chat.fullOutputUnavailable"));
    } finally {
      setLoadingFull(false);
    }
  }

  // Reuse the existing ToolCallBlock so user-run bash looks identical to an
  // agent-run bash tool call: same header, collapse behavior, result pane.
  // Synthesize an equivalent ToolCallContent + ToolResultMessage pair.
  const toolName = message.excludeFromContext ? "bash (local)" : "bash";
  const block: ToolCallContent = {
    type: "toolCall",
    toolCallId: `bash-${message.timestamp ?? ""}`,
    toolName,
    input: { command: message.command },
  };
  const result: ToolResultMessage | undefined = isPending
    ? undefined
    : {
        role: "toolResult",
        toolCallId: block.toolCallId,
        toolName,
        content: displayOutput ? [{ type: "text", text: displayOutput }] : [],
        isError,
        timestamp: message.timestamp,
      };

  // pi keeps the end of a long output (2000 lines or 50KB) and writes all of it
  // to a temp file. The card's result is that end, so the line under it says so
  // and offers the rest, or says why pi could not save it, as pi's
  // `bashTruncationNote()`. It sits inside the expanded card: loading the file
  // changes the text right above it.
  const linkStyle: CSSProperties = { color: "var(--accent)", fontSize: 11, textDecoration: "underline" };
  const truncationNote = fullError
    ?? (fullShown ? t("chat.fullOutputShown")
      : !fullOutputUrl && message.fullOutputError ? t("chat.fullOutputNotSaved", { error: message.fullOutputError })
      : t("chat.outputTruncated"));
  const fullOutputFooter = message.truncated ? (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "baseline",
        gap: "2px 10px",
        padding: "5px 10px",
        fontSize: 11,
        color: "var(--text-dim)",
        borderTop: `1px solid ${isError ? "rgba(248,113,113,0.3)" : "rgba(34,197,94,0.15)"}`,
      }}
    >
      <span role="status">{truncationNote}</span>
      {fullOutputUrl && !fullShown && (
        <button
          type="button"
          onClick={loadFullOutput}
          disabled={loadingFull}
          style={{ ...linkStyle, background: "none", border: "none", cursor: loadingFull ? "default" : "pointer", padding: 0 }}
        >
          {loadingFull ? t("chat.loadingFullOutput") : t("chat.viewFullOutput")}
        </button>
      )}
      {fullOutputUrl && (
        <a href={apiPath(`${fullOutputUrl}&download=1`)} style={linkStyle}>
          {t("chat.downloadFullOutput")}
        </a>
      )}
    </div>
  ) : null;

  // No top margin: transcript rows keep their margins inside (useSkipOffscreenRows),
  // so the row above already ends in its gap.
  return (
    <div style={{ marginBottom: 6 }}>
      <ToolCallBlock block={block} result={result} resultFooter={fullOutputFooter} />
    </div>
  );
}

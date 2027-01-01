import { SplitFilesView } from "@web/content/diff/PatchDiffView";
import { useCallback, useState, useEffect, useMemo, type ReactNode } from "react";
import { FileText } from "@web/content/highlighting/HighlightedText";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { useFoldInPlace } from "@/hooks/useFoldInPlace";
import { formatStepStart } from "@web/sessions/stream/step-start";
import { toolClockMs, type ToolClock } from "@web/sessions/stream/tool-clock";
import { editPreviewFile } from "@web/content/diff/edit-preview";
import { applyPatchResultHasFailures } from "@web/content/diff/apply-patch";
import { isApplyPatchToolName, isEditToolName } from "@web/chat/messages/tool-names";
import { isToolCallExpanded, setToolCallExpanded } from "@web/chat/messages/tool-call-expansion";
import type { SubagentToolDetails } from "@pi-web-desktop/contracts/subagents";
import { CODEMODE_TOOL_NAME, codemodeCalls, codemodeScript, codemodeScriptPreview, stripCodemodeHeader } from "@web/sessions/stream/codemode-view";
import { CodemodeCallList } from "./CodemodeToolView";
import { PluginToolCard } from "../extensions/PluginToolCard";
import { useWebCardForCall } from "../extensions/web-card-context";
import type { WebCardTool } from "@pi-web-desktop/session-content/web-card-shell";
import { toolFieldsOfInput, toolInputPreview } from "@web/chat/messages/tool-fields";
import { parseStreamingJson } from "@earendil-works/pi-ai/utils/json-parse";
import { mcpToolLabel, prettyMcpResultText } from "@web/chat/messages/mcp-tool-display";
import { TRANSCRIPT_NOTICE_WARNING_COLOR } from "@web/chat/notices/TranscriptNotices";
import type { ToolResultMessage, ToolCallContent } from "@pi-web-desktop/session-content/types";
import {
  PairedDiffResult,
  getApplyPatchFiles,
  summarizeApplyPatchInput,
  getResultDiff,
  singlePatchPath,
  readImageUnsupportedModel,
  ResultImages,
  PairedResult,
} from "./ToolResultBlock";
import { getMessageImages } from "../messages/message-content";
import { getToolCallInputText, getWrittenFileText, toolFilePath, ToolFieldRows } from "./ToolFields";

function isSubagentToolDetails(value: unknown): value is SubagentToolDetails {
  if (!value || typeof value !== "object") return false;
  const details = value as Partial<SubagentToolDetails>;
  return details.kind === "pi-web-subagent" && typeof details.sessionId === "string";
}

/** Below this a tool card shows no time: it would read 0.0s on every quick read or search. */
export const TOOL_DURATION_MIN_MS = 100;

/** A tool's run time as the pi CLI's "Took" writes it: 2.4s, then 3m 5s, then 1h 2m 5s. */
export function formatToolDuration(ms: number): string {
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const totalSeconds = Math.floor(seconds);
  const minutes = Math.floor(totalSeconds / 60);
  const remainder = totalSeconds % 60;
  if (minutes < 60) return `${minutes}m ${remainder}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m ${remainder}s`;
}

/**
 * A card's time before its result message: the run so far, redrawn each second as pi's TUI
 * redraws its `Elapsed`, then pi's measured time once the call ends. Its own state, so a tick
 * re-renders only this span.
 */
function ToolClockTime({ clock }: { clock: ToolClock }) {
  const running = "startedAt" in clock;
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(performance.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  const ms = toolClockMs(clock, now);
  if (ms < TOOL_DURATION_MIN_MS) return null;
  return <span style={{ fontSize: 11, color: "var(--text-dim)", flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{formatToolDuration(ms)}</span>;
}

// `resultFooter` is drawn under the result, so only while the card is expanded:
// what it offers acts on the result the reader is looking at.
// `notRun`: the message ended aborted or in an error, so pi ran none of its
// calls and no result will come (pi-agent-core's agent loop).
export function ToolCallBlock({ block, result, notRun, duration, startedAt, clock, onOpenSubagent, resultFooter }: { block: ToolCallContent; result?: ToolResultMessage; notRun?: boolean; duration?: number; startedAt?: number; clock?: ToolClock; onOpenSubagent?: (sessionId: string, label: string) => void; resultFooter?: ReactNode }) {
  const { t } = useI18n();
  // A web plugin's card (ADR 0008) takes the body's place; the header stays this card's.
  const webCard = useWebCardForCall(block.toolName, block.toolCallId);
  const [webCardFailed, setWebCardFailed] = useState(false);
  const onWebCardFailed = useCallback(() => setWebCardFailed(true), []);
  const webCardStatus: WebCardTool["status"] = result ? (result.isError ? "error" : "done") : notRun ? "error" : "running";
  const webCardTool = useMemo<WebCardTool>(() => ({
    toolCallId: block.toolCallId,
    name: block.toolName,
    args: block.input,
    status: webCardStatus,
    ...(result ? { result: { content: result.content, details: result.details } } : {}),
  }), [block.toolCallId, block.toolName, block.input, webCardStatus, result]);
  const [expanded, setExpanded] = useState(() => isToolCallExpanded(block.toolCallId));
  const { ref: headerRef, holdPlace } = useFoldInPlace<HTMLDivElement>(expanded);
  const toggleExpanded = () => {
    const next = !expanded;
    if (!next) holdPlace();
    setToolCallExpanded(block.toolCallId, next);
    setExpanded(next);
  };
  const writtenFileText = getWrittenFileText(block);
  const inputStr = writtenFileText ?? getToolCallInputText(block);
  // A read's text and a write's take their file's colors, as in pi's TUI; an error does not.
  const filePath = toolFilePath(block);
  const readPath = block.toolName === "read" && !result?.isError ? filePath : null;
  const isStreamingInput = block.rawInput !== undefined;
  const isEditTool = isEditToolName(block.toolName);
  const resultDiff = result && !result.isError ? getResultDiff(result) : null;
  // A call that names no file (an anchor-addressed edit) is labelled with the
  // one file its result's patch changed, the path its TUI renderer shows.
  const resultDiffText = resultDiff?.text;
  const resultPatchPath = useMemo(() => singlePatchPath(resultDiffText), [resultDiffText]);
  const patchFiles = getApplyPatchFiles(block, result);
  // An edit whose arguments are complete and whose result has not arrived yet:
  // the diff its edits make, until the result's own diff replaces it (#1625).
  // A call that will never run (its message aborted or failed) gets none: pi's
  // TUI gives it an error result instead of a preview.
  const editPreviewInput = expanded && isEditTool && !isStreamingInput && !result && !notRun ? block.input : null;
  const editPreview = useMemo(() => {
    const file = editPreviewInput === null ? null : editPreviewFile(editPreviewInput);
    return file ? [file] : null;
  }, [editPreviewInput]);
  const patchLabel = isApplyPatchToolName(block.toolName)
    ? summarizeApplyPatchInput(block)
    : null;
  // A script and the calls it made, instead of the input JSON. Streamed input is
  // still incomplete JSON and keeps the generic view.
  const codemodeCode = block.toolName === CODEMODE_TOOL_NAME && !isStreamingInput ? codemodeScript(block.input) : null;
  const codemode = codemodeCode === null ? null : { code: codemodeCode, ...codemodeCalls(result?.details) };
  // A running script's progress snapshot has calls but no content yet.
  const codemodeRunning = codemode !== null && result !== undefined && result.content.length === 0;

  // Flat arguments as rows instead of a JSON blob, unless the card has a view of
  // its own (a write's file text, codemode, an applied patch). See `apps/web/src/chat/messages/tool-fields.ts`.
  // Input still streaming goes through pi's own partial parse, the arguments its
  // TUI draws live, so a multi-line command shows its lines before the call ends.
  const toolFields =
    expanded && writtenFileText === null && codemode === null && patchFiles === null
      ? toolFieldsOfInput(isStreamingInput ? parseStreamingJson(block.rawInput) : block.input)
      : null;

  // `server/tool` instead of the registered `mcp__server__tool`, as pi's TUI shows it.
  const mcpLabel = mcpToolLabel(block.toolName, result?.details);

  // Result display
  const resultContent = result ? (codemode ? stripCodemodeHeader(result.content) : result.content) : [];
  const joinedResultText = result
    ? resultContent.filter((b): b is { type: "text"; text: string } => b.type === "text").map((b) => b.text).join("\n")
    : null;
  const resultText = mcpLabel && joinedResultText !== null ? prettyMcpResultText(joinedResultText) : joinedResultText;
  const resultImages = getMessageImages(resultContent);
  const resultIsEmpty = resultText === null ? false : (resultText.trim() === "(no output)" || resultText.trim() === "");
  const isError = (result?.isError ?? false)
    || (isApplyPatchToolName(block.toolName) && applyPatchResultHasFailures(result?.details));
  const subagent = isSubagentToolDetails(result?.details) ? result.details : null;
  const imageUnsupportedBy = readImageUnsupportedModel(block.toolName, result?.details);
  const codemodeCallCount = codemode ? codemode.calls.length + codemode.omitted : 0;
  const showWebCard = webCard !== null && !webCardFailed && !isStreamingInput;
  // Neutral until the call has its final result, as pi's TUI draws a call in
  // `toolPendingBg` until then: a running card read the same as a finished one (#2062).
  // A shell's live output is a partial result, so a ticking clock also means running.
  // A call that will never run keeps its old look.
  const pending = !isError && !notRun && (result === undefined || (clock !== undefined && "startedAt" in clock));
  const divider = isError ? "1px solid rgba(248,113,113,0.25)" : pending ? "1px solid var(--border)" : "1px solid rgba(34,197,94,0.2)";

  const background = isError ? "rgba(248,113,113,0.05)" : pending ? "var(--bg-subtle)" : "rgba(34,197,94,0.04)";

  return (
    <div
      data-transcript-card=""
      data-tool-state={isError ? "error" : pending ? "pending" : "done"}
      style={{
        borderRadius: 7,
        overflow: "clip",
        fontSize: 12,
        border: isError ? "1px solid rgba(248,113,113,0.45)" : pending ? "1px solid var(--border)" : "1px solid rgba(34,197,94,0.25)",
        background,
      }}
    >
      {/* ── Tool call header ── */}
      <div
        ref={headerRef}
        className={`transcript-card-header${expanded ? " is-open" : ""}`}
        // Stuck over the body, the card's tint needs the page's color under it.
        style={{ display: "flex", alignItems: "stretch", minWidth: 0, background: expanded ? `linear-gradient(${background}, ${background}), var(--bg)` : undefined }}
      >
        <button
          aria-expanded={expanded}
          onClick={toggleExpanded}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 7,
            flex: 1,
            minWidth: 0,
            padding: "6px 10px",
            background: "none",
            border: "none",
            color: "var(--text-muted)",
            cursor: "pointer",
            fontSize: 12,
            textAlign: "left",
          }}
        >
          <span
            title={mcpLabel ? block.toolName : undefined}
            style={{ color: isError ? "var(--danger)" : pending ? "var(--text-muted)" : "var(--success)", fontFamily: "var(--font-mono)", fontWeight: 600, fontSize: 11, flexShrink: 0 }}
          >
            {mcpLabel ? (
              <>
                <span style={{ fontWeight: 500, opacity: 0.75 }}>{mcpLabel.server}/</span>
                {mcpLabel.tool}
              </>
            ) : block.toolName}
          </span>
          <span dir="auto" style={{ color: "var(--text-dim)", fontFamily: "var(--font-mono)", fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, minWidth: 0 }}>
            {isStreamingInput
              ? t("chat.generatingToolInput")
              : (patchLabel ?? (codemode ? codemodeScriptPreview(codemode.code) : toolInputPreview(block.input, resultPatchPath, block.toolName)))}
          </span>
          {codemodeCallCount > 0 && (
            <span style={{ fontSize: 11, color: "var(--text-dim)", flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>
              {codemodeCallCount === 1 ? t("codemode.callCountOne") : t("codemode.callCount", { count: codemodeCallCount })}
            </span>
          )}
          {duration !== undefined ? (
            <span title={startedAt !== undefined ? t("chat.stepStarted", { time: formatStepStart(startedAt) }) : undefined} style={{ fontSize: 11, color: "var(--text-dim)", flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{formatToolDuration(duration)}</span>
          ) : clock && (
            // Keyed by the start: a reconnect's replayed start gives a new one, and a stale tick would count from it.
            <ToolClockTime key={"startedAt" in clock ? clock.startedAt : "ended"} clock={clock} />
          )}
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="var(--text-dim)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, transform: expanded ? "rotate(180deg)" : "none", transition: "transform 0.15s" }}>
            <polyline points="2 3.5 5 6.5 8 3.5" />
          </svg>
        </button>
        {subagent && onOpenSubagent && (
          <button
            type="button"
            onClick={() => onOpenSubagent(subagent.sessionId, subagent.description || subagent.profile)}
            title={t("subagent.openTab")}
            aria-label={t("subagent.openTab")}
            style={{ width: 32, display: "grid", placeItems: "center", border: "none", borderLeft: "1px solid var(--border)", background: "none", color: "var(--text-muted)", cursor: "pointer", flexShrink: 0 }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="7" width="14" height="11" rx="2" /><path d="M9 11h.01M15 11h.01M9 15h6M12 7V4M10 4h4" /></svg>
          </button>
        )}
      </div>

      {/* ── A web plugin's card: shown expanded, and always while it waits on an answer ── */}
      {showWebCard && (expanded || webCard.requestId !== null) && (
        <div style={{ borderTop: divider, background: "var(--bg)" }}>
          <PluginToolCard
            sessionId={webCard.sessionId}
            cwd={webCard.cwd}
            tool={webCardTool}
            requestId={webCard.requestId}
            onAnswer={webCard.answer}
            onFallBack={webCard.fallBack}
            onFailed={onWebCardFailed}
          />
        </div>
      )}

      {!showWebCard && (<>
      {/* ── Expanded: input args (only when no richer view exists); a codemode script in place of its JSON ── */}
      {expanded && (isStreamingInput || !isEditTool || (!result && !notRun && !editPreview)) && !patchFiles && (
        toolFields ? (
          <div
            style={{
              padding: "6px 10px 8px",
              background: "var(--bg-subtle)",
              borderTop: divider,
            }}
          >
            <ToolFieldRows fields={toolFields} />
          </div>
        ) : (
          <pre
            style={{
              margin: 0,
              padding: "8px 10px",
              color: "var(--text-muted)",
              fontSize: "calc(12px + var(--chat-font-size-offset, 0px))",
              lineHeight: 1.5,
              overflow: "auto",
              background: "var(--bg-subtle)",
              borderTop: divider,
              whiteSpace: "pre-wrap",
              wordBreak: "break-all",
            }}
          >
            {codemode
              ? codemode.code.replace(/\r/g, "").trimEnd()
              : writtenFileText !== null && filePath !== null
                ? <FileText text={writtenFileText} path={filePath} />
                : inputStr}
          </pre>
        )
      )}

      {/* ── Expanded: the calls a codemode script made ── */}
      {expanded && codemode && (
        <CodemodeCallList calls={codemode.calls} omitted={codemode.omitted} divider={divider} />
      )}

      {/* ── Expanded: result images ── */}
      {expanded && resultImages.length > 0 && <ResultImages images={resultImages} isError={isError} />}

      {/* ── The model saw a placeholder for the result's image: shown collapsed too, as pi's TUI does ── */}
      {imageUnsupportedBy && (
        <div
          data-image-unsupported-notice
          style={{
            padding: "6px 10px",
            color: TRANSCRIPT_NOTICE_WARNING_COLOR,
            fontSize: "calc(12px + var(--chat-font-size-offset, 0px))",
            lineHeight: 1.5,
            background: "var(--bg)",
            borderTop: "1px solid rgba(34,197,94,0.15)",
          }}
        >
          {t("chat.readImageUnsupported", { model: imageUnsupportedBy })}
        </div>
      )}

      {/* ── Expanded: a pending edit's diff, from its arguments ── */}
      {editPreview && (
        <div style={{ borderTop: divider, background: "var(--bg)" }}>
          <SplitFilesView files={editPreview} />
        </div>
      )}

      {/* ── Expanded: applied-patch split diff ── */}
      {expanded && patchFiles && (
        <div style={{ borderTop: divider, background: "var(--bg)" }}>
          <SplitFilesView files={patchFiles} />
        </div>
      )}

      {/* ── Expanded: the result's applied diff ── */}
      {expanded && resultDiff && !patchFiles && (
        <PairedDiffResult
          diff={resultDiff}
        />
      )}

      {/* ── Paired result — only shown when expanded ── */}
      {expanded && result && patchFiles && isError && (
        <PairedResult
          text={resultText ?? ""}
          isEmpty={resultIsEmpty}
          isError={isError}
        />
      )}
      {expanded && result && !patchFiles && !codemodeRunning && !resultDiff && (!resultIsEmpty || resultImages.length === 0) && (
        <PairedResult
          text={resultText ?? ""}
          isEmpty={resultIsEmpty}
          isError={isError}
          pending={pending}
          filePath={readPath}
        />
      )}
      </>)}
      {expanded && result && resultFooter}
    </div>
  );
}

import type { BashExecutionMessage } from "@pi-web-desktop/session-content/types";
import { liveOutputPreview, LIVE_OUTPUT_PREVIEW_LINES } from "@pi-web-desktop/session-content/message-display";
import { MessageView } from "../messages/MessageView";
import { phaseLabel } from "@web/sessions/stream/chat-phase-label";
import { StreamingReply } from "../messages/StreamingReply";
import type { Props } from "../chat-types";
import type { useChatSession } from "../useChatSession";
import type { useDisplayedTurns } from "./useDisplayedTurns";
import type { useCardContext } from "../extensions/useCardContext";
import type { usePromptAnchor } from "./usePromptAnchor";

export function LiveTurn({ props, chatSession, turns, cards, anchor }: {
  props: Props;
  chatSession: ReturnType<typeof useChatSession>;
  turns: ReturnType<typeof useDisplayedTurns>;
  cards: ReturnType<typeof useCardContext>;
  anchor: ReturnType<typeof usePromptAnchor>;
}) {
  const { session, onOpenFile, onOpenSubagent } = props;
  const { t, isStreaming, hasStreamingContent } = chatSession;
  const {
    runtime: { agentRunning, agentPhase, bashRunning, pendingBash, sessionIdRef },
    stream: { streamingStore },
    model: { modelNames },
    context: { isCompacting },
    queue: { queuedMessages },
  } = chatSession.agent;
  const { toolResultsMap } = turns;
  const { messageCwd } = cards;
  const { updatePromptAnchor } = anchor;
  return (
    <>
      {isStreaming && hasStreamingContent && (
        <StreamingReply store={streamingStore} onCommit={updatePromptAnchor} toolResults={toolResultsMap} modelNames={modelNames} cwd={messageCwd} onOpenFile={onOpenFile} onOpenSubagent={onOpenSubagent} />
      )}

      {(agentRunning || isCompacting) && !hasStreamingContent && (agentPhase || isCompacting) && (
        <div className="break-words py-2 text-[13px] text-text-muted">
          <span className="animate-[pulse_1.5s_infinite]">{phaseLabel(agentPhase, t, isCompacting, (queuedMessages?.steering.length ?? 0) + (queuedMessages?.followUp.length ?? 0))}</span>
        </div>
      )}

      {bashRunning && !pendingBash && (
        <div className="py-2 text-[13px] text-text-muted">
           <span className="animate-[pulse_1.5s_infinite]">{t("chat.runningCommand")}</span>
        </div>
      )}

      {pendingBash && (
        <MessageView
          message={{
            role: "bashExecution",
            command: pendingBash.command,
            output: "",
            ...pendingBash.result,
            excludeFromContext: pendingBash.excludeFromContext,
            // Its own card: a later command's does not open because this one was opened.
            timestamp: pendingBash.startedAt,
          } as BashExecutionMessage}
          sessionId={session?.id ?? sessionIdRef.current ?? undefined}
          onOpenSubagent={onOpenSubagent}
        />
      )}
      {pendingBash?.liveOutput && !pendingBash.result && (
        // Its last lines while it runs, at most as many rows once wrapped, as pi's
        // TUI previews a command: the box keeps the bottom rows, a long line's end.
        <div
          aria-live="off"
          className="rounded-md border border-border px-2.5 py-1.5 font-mono text-[12px] leading-[1.45] text-text-muted"
          style={{ marginTop: -2, background: "var(--tool-bg)" }}
        >
          <pre
            className="m-0 flex flex-col justify-end overflow-hidden whitespace-pre-wrap break-words"
            style={{ maxHeight: `${LIVE_OUTPUT_PREVIEW_LINES * 1.45}em` }}
          >
            <span>{liveOutputPreview(pendingBash.liveOutput)}</span>
          </pre>
        </div>
      )}
    </>
  );
}

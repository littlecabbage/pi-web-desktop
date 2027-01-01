import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import type { AgentWireEvent } from "@pi-web-desktop/session-content/agent-events";
import { useCallback } from "react";
import { stripAnsi } from "@pi-web-desktop/session-content/ansi";
import type { ToolResultMessage } from "@pi-web-desktop/session-content/types";
import { normalizeToolCalls } from "@pi-web-desktop/session-content/normalize";
import { deleteSessionViewSnapshot } from "@web/client/session-view-cache";
import { rekeyDraft } from "@web/storage/draft-store";
import { userMessageKey } from "@web/sessions/recovery/prompt-recovery";
import { withLiveUserEntryId } from "@web/sessions/stream/message-keys";
import { withImageUrls } from "@pi-web-desktop/session-content/live-images";
import { isBlankUserMessage, isHiddenCustomMessage } from "@pi-web-desktop/session-content/message-display";
import { isNestedToolExecutionEvent, isSystemMessageEvent, toolResultFromExecutionEnd } from "@pi-web-desktop/session-content/agent-event-wire";
import { getToolExecutionProgress } from "@web/sessions/stream/tool-execution-progress";
import { CODEMODE_TOOL_NAME, getCodemodeProgress } from "@web/sessions/stream/codemode-view";
import { extensionErrorMessage } from "@pi-web-desktop/contracts/startup-issues";
import { withTranscriptNotices } from "@pi-web-desktop/contracts/transcript-notices";
import { applyToolClockEvent, endedToolClocks, withoutToolClock } from "@web/sessions/stream/tool-clock";
import type { SessionScope, AgentStateResponse } from "../session-types";
import { normalizeQueuedMessages } from "../queue/queued-messages";
import { agentEndInfo } from "./agent-end";
import { readCompactResult } from "../commands/compact-result";
import type { useHistoryState } from "../history/useHistoryState";
import type { useRunState } from "../lifecycle/useRunState";
import type { useSessionBindings } from "../lifecycle/useSessionBindings";
import type { useModelBindings } from "../lifecycle/useModelBindings";
import type { useEventConnection } from "./useEventConnection";
import type { useSessionContext } from "../history/useSessionContext";
import type { useSessionHistory } from "../history/useSessionHistory";
import type { useSendRecovery } from "../recovery/useSendRecovery";
import type { useSessionReconciliation } from "./useSessionReconciliation";

export function useAgentEvents({
  scope, records, run, bindings, selection, connection, usage, reads, recovery, reconciliation,
}: {
  scope: SessionScope;
  records: ReturnType<typeof useHistoryState>;
  run: ReturnType<typeof useRunState>;
  bindings: ReturnType<typeof useSessionBindings>;
  selection: ReturnType<typeof useModelBindings>;
  connection: ReturnType<typeof useEventConnection>;
  usage: ReturnType<typeof useSessionContext>;
  reads: ReturnType<typeof useSessionHistory>;
  recovery: ReturnType<typeof useSendRecovery>;
  reconciliation: ReturnType<typeof useSessionReconciliation>;
}) {
  const { onAgentEnd, onSessionEnded, onToolEnd, onSessionForked, onStreamOutput } = scope;
  const { setMessages, setActiveToolResults, setToolClocks, setLiveUserEntryIds } = records;
  const {
    dispatch, setAgentRunning, setPendingBash, setRetryInfo, contextUsageRequestIdRef, setSystemPrompt,
    setIsCompacting, setCompactError, setCompactResult, setAgentPhase, addNotice, setQueuedMessages,
  } = run;
  const {
    sessionIdRef, handleExtensionUiRequest, removeExtensionDialog, extensionUiConnected,
    applyExtensionDisplays, endedSessionRef, agentRunningRef, sdkAgentActiveRef, rpcPromptPendingRef,
    bashRunningRef, handleAgentEventRef, promptRunIdRef, optimisticUserMessageKeyRef, optimisticUserMessageRef,
    deliveredUserMessageRef, sessionReadSeqRef, readsBeforeRunEndRef, markPromptLanded,
  } = bindings;
  const { sessionHookMountedRef, syncLiveModel } = selection;
  const { closeEvents, cancelEventStreamGrace, scheduleEventStreamClose } = connection;
  const { applyLiveUsage, refreshContextUsage, invalidateSessionReads } = usage;
  const { loadSession } = reads;
  const { settleUiStage, notifyPromptStage } = recovery;
  const { idleMessageReadsRef } = reconciliation;

  const handleAgentEvent = useCallback((event: AgentWireEvent) => {
    if (endedSessionRef.current) return;
    switch (event.type) {
      case "session_ended": {
        const sid = sessionIdRef.current;
        if (!sid || event.sessionId !== sid) return;
        // The owner leaves the session (a fresh composer, or the tab closes) and this view
        // unmounts; until then nothing reconnects, which would start the runtime again.
        endedSessionRef.current = sid;
        cancelEventStreamGrace();
        closeEvents();
        deleteSessionViewSnapshot(sid);
        onSessionEnded?.(sid);
        return;
      }
      case "session_replaced": {
        // An extension command's ctx.newSession() (#2155): the page goes to the new session as
        // after a fork, the composer's draft with it; this session closes once the command ends.
        const sid = sessionIdRef.current;
        if (!sid || event.sessionId !== sid || typeof event.newSessionId !== "string" || !event.newSessionId) return;
        endedSessionRef.current = sid;
        cancelEventStreamGrace();
        closeEvents();
        const input = scope.chatInputRef?.current;
        if (input) input.rekeyDraft(sid, event.newSessionId);
        else rekeyDraft(sid, event.newSessionId);
        onSessionForked?.(event.newSessionId);
        return;
      }
      case "connected": {
        dispatch({ type: "end" });
        extensionUiConnected(Array.isArray(event.pendingExtensionUiIds) ? event.pendingExtensionUiIds : undefined);
        // The replay that follows brings each running call's start with its elapsed time.
        setToolClocks(endedToolClocks);
        if (event.isStreaming === true) {
          cancelEventStreamGrace();
          sdkAgentActiveRef.current = true;
          agentRunningRef.current = true;
          setAgentRunning(true);
          // The server replays every tool call still running right after this
          // event, so start from none: a call that ended while the stream was
          // down must not stay listed.
          setAgentPhase({ kind: "waiting_model" });
        }
        // Opening the stream is what resumes an idle-reaped session, so the
        // mount's state read may have found no runtime: no usage to show, and
        // not the model pi fell back to or a saved level the file shows as auto.
        if (sessionIdRef.current) void refreshContextUsage(sessionIdRef.current, { model: true });
        break;
      }
      case "agent_start":
        markPromptLanded();
        cancelEventStreamGrace();
        sdkAgentActiveRef.current = true;
        agentRunningRef.current = true;
        setAgentRunning(true);
        setAgentPhase({ kind: "waiting_model" });
        // A retry's wait is over once its run starts, as pi's TUI shows it: the
        // successful auto_retry_end comes only with the retry's first complete
        // reply, which can stream for minutes.
        setRetryInfo(null);
        dispatch({ type: "start" });
        break;
      case "agent_end":
        // One logical prompt can emit multiple agent_end events before retrying,
        // compacting, or continuing messages queued by extension handlers.
        // Keep the stream open until prompt_done/agent_settled and the idle grace.
        if (!agentRunningRef.current) break;
        setAgentPhase(null);
        setRetryInfo(null);
        dispatch({ type: "end" });
        if (sessionIdRef.current) {
          const sid = sessionIdRef.current;
          invalidateSessionReads(sid);
          const runId = promptRunIdRef.current;
          const usageRequestId = ++contextUsageRequestIdRef.current;
          loadSession(sid);
          fetch(`/api/agent/${encodeURIComponent(sid)}`)
            .then((r) => r.ok ? r.json() : null)
            .then((d: { state?: AgentStateResponse } | null) => {
              if (!d || !sessionHookMountedRef.current || sessionIdRef.current !== sid || promptRunIdRef.current !== runId) return;
              syncLiveModel(d.state);
              applyLiveUsage(d.state, sid, runId, usageRequestId);
              if (d.state?.systemPrompt !== undefined) setSystemPrompt(d.state.systemPrompt ?? null);
              applyExtensionDisplays(d.state);
              // Aborted turns can leave messages queued in pi (delivered with the
              // next turn); dead wrapper (no state) means the queue is gone.
              setQueuedMessages(normalizeQueuedMessages(d.state?.queuedMessages));
            })
            .catch(() => {});
        }
        break;
      case "agent_settled": {
        const agentWasActive = sdkAgentActiveRef.current;
        sdkAgentActiveRef.current = false;
        if (!agentWasActive || rpcPromptPendingRef.current) break;

        const sid = sessionIdRef.current;
        const wasRunning = settleUiStage();
        setIsCompacting(false);
        if (sid) {
          // agent_end already let go of the older reads, and the read it started
          // came after the end: only with none since does one predate it.
          if (sessionReadSeqRef.current === readsBeforeRunEndRef.current) invalidateSessionReads(sid);
          void loadSession(sid);
          scheduleEventStreamClose(sid);
        }
        if (wasRunning) {
          onAgentEnd?.(agentEndInfo(event));
        }
        break;
      }
      case "prompt_done":
        {
          markPromptLanded();
          const runId = promptRunIdRef.current;
          const promptWasPending = rpcPromptPendingRef.current;
          rpcPromptPendingRef.current = false;
          optimisticUserMessageKeyRef.current = null;
          const firstNotification = notifyPromptStage(runId, agentEndInfo(event));
          if (!promptWasPending && !firstNotification) break;

          const sid = sessionIdRef.current;
          if (sid) void loadSession(sid);
          // An extension-injected agent may already have started before the
          // command's prompt_done. Keep that active stage visible and let its
          // agent_settled event perform the next completion transition.
          if (!sdkAgentActiveRef.current) {
            settleUiStage();
            if (sid) scheduleEventStreamClose(sid);
          }
        }
        break;
      case "prompt_error":
        addNotice({ type: "error", message: event.errorMessage || "Command failed" });
        break;
      case "extension_error":
        addNotice({
          type: "error",
          message: extensionErrorMessage(event.extensionPath, event.error || "Extension command failed"),
        });
        break;
      case "message_start":
      case "message_update": {
        // Ignore streaming events arriving after this run already finished
        // (e.g. SSE data buffered while the tab was frozen, flushed after
        // reconcile) — they would resurrect a ghost streaming bubble.
        if (!agentRunningRef.current) break;
        // Transcript system messages (prompt and tool loadout) are filtered
        // server-side; keep them out of the chat should one arrive.
        if (isSystemMessageEvent(event)) break;
        if (event.type === "message_start") {
          const msg = event.message;
          if (msg.role === "user") break;
          if ("content" in msg && msg.role === "assistant") {
            dispatch({ type: "snapshot", message: msg });
            if (msg.content.length > 0) setAgentPhase(null);
          } else {
            setAgentPhase(null);
          }
        } else {
          const delta = event.assistantMessageEvent;
          dispatch({ type: "delta", event: delta });
          if (delta.type !== "toolcall_start" && delta.type !== "toolcall_delta") {
            setAgentPhase(null);
          }
        }
        onStreamOutput?.();
        break;
      }
      case "user_message_entry": {
        // The entry pi appended for the user message_end just before (#1746).
        let delivered = deliveredUserMessageRef.current;
        deliveredUserMessageRef.current = null;
        // Its images came without their data: a message with no bubble of this page's own (a
        // steer, another page's prompt) can load them now that its entry has a name.
        const shown = delivered?.messages.at(-1);
        const sid = sessionIdRef.current;
        if (delivered && sid && shown?.role === "user" && event.timestamp === delivered.timestamp) {
          const loadable = withImageUrls(shown, sid, event.entryId);
          if (loadable !== shown) {
            delivered = { ...delivered, messages: [...delivered.messages, loadable] };
            setMessages((prev) => (prev.includes(shown) ? prev.map((message) => (message === shown ? loadable : message)) : prev));
          }
        }
        setLiveUserEntryIds((ids) => withLiveUserEntryId(ids, delivered, event));
        break;
      }
      case "tool_result_entry": {
        const sid = sessionIdRef.current;
        if (!sid) break;
        setMessages((prev) => {
          const index = prev.findLastIndex((message) => message.role === "toolResult" && message.toolCallId === event.toolCallId);
          const loadable = index < 0 ? null : withImageUrls(prev[index], sid, event.entryId);
          return loadable && loadable !== prev[index] ? [...prev.slice(0, index), loadable, ...prev.slice(index + 1)] : prev;
        });
        break;
      }
      case "message_end": {
        // Same late-event guard: after reconcile finished this run,
        // loadSession already loaded this message from the session file —
        // appending it again would duplicate it.
        if (!agentRunningRef.current) {
          // An extension's sendMessage({ display: true }) while idle (a timer, a
          // watcher): pi appends it to the session before this event, so a session
          // read (the live wrapper's SessionManager) shows it, as pi's TUI prints it at once.
          const idle = event.message;
          if (idle.role === "custom" && !isHiddenCustomMessage(idle) && sessionIdRef.current) {
            idleMessageReadsRef.current?.(sessionIdRef.current);
          }
          break;
        }
        if (isSystemMessageEvent(event)) break;
        const completed = event.message;
        // Nothing to show, and not the prompt the bubble waits for: `/context`
        // starts such a run while its own bubble is up (#2222).
        if (isBlankUserMessage(completed)) break;
        if (completed.role === "user") {
          // Delivered steering/follow-up messages surface here as user
          // messages. The run's initial prompt also emits one, but handleSend
          // already appended it optimistically. Consume only the still-adjacent
          // optimistic bubble; later same-text queue deliveries must render.
          const delivered = normalizeToolCalls(completed);
          const deliveredKey = userMessageKey(delivered);
          const optimisticKey = optimisticUserMessageKeyRef.current;
          optimisticUserMessageKeyRef.current = null;
          const bubble = optimisticKey === deliveredKey ? optimisticUserMessageRef.current : null;
          deliveredUserMessageRef.current = { timestamp: delivered.timestamp, messages: bubble ? [bubble, delivered] : [delivered] };
          // While the run's own bubble waits, a delivered user message is its prompt.
          if (optimisticKey) markPromptLanded();
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            if (optimisticKey && last?.role === "user" && userMessageKey(last) === optimisticKey) {
              return optimisticKey === deliveredKey
                ? prev
                : [...prev.slice(0, -1), delivered];
            }
            return [...prev, delivered];
          });
        } else {
          // pi's notices.* (#1265): the wrapper sends them beside the message.
          const notices = event.transcriptNotices;
          setMessages((prev) => [...prev, withTranscriptNotices(normalizeToolCalls(completed), notices)]);
          if (completed.role === "toolResult") {
            const callId = (completed as ToolResultMessage).toolCallId;
            setToolClocks((prev) => withoutToolClock(prev, callId));
            setActiveToolResults((prev) => {
              if (!prev.has(callId)) return prev;
              const next = new Map(prev);
              next.delete(callId);
              return next;
            });
          }
          if (completed.role === "assistant") {
            const sid = sessionIdRef.current;
            if (sid) void refreshContextUsage(sid);
          }
        }
        dispatch({ type: "end" });
        setAgentPhase({ kind: "waiting_model" });
        break;
      }
      case "tool_execution_start": {
        // A call a tool made itself (a codemode script's) belongs to its
        // parent's card; listed here it would show as a top-level running tool,
        // and a call cut off by its script can end after the parent did.
        if (isNestedToolExecutionEvent(event)) break;
        const id = event.toolCallId;
        const name = event.toolName;
        const startedAt = performance.now();
        setToolClocks((prev) => applyToolClockEvent(prev, event, startedAt));
        setAgentPhase((prev) => {
          const tools = prev?.kind === "running_tools" ? [...prev.tools] : [];
          if (!tools.some((t) => t.id === id)) tools.push({ id, name });
          return { kind: "running_tools", tools };
        });
        break;
      }
      case "tool_execution_update": {
        if (isNestedToolExecutionEvent(event)) break;
        const id = event.toolCallId;
        const name = event.toolName;
        const partialResult = event.partialResult as Partial<ToolResultMessage> | undefined;
        const content = partialResult?.content;
        // Live output for shells; for codemode, the calls its script has made so far.
        if ((name === "bash" || name === "powershell" || name === CODEMODE_TOOL_NAME) && Array.isArray(content)) {
          setActiveToolResults((prev) => {
            const next = new Map(prev);
            next.set(id, {
              role: "toolResult",
              toolCallId: id,
              toolName: name,
              content,
              isError: partialResult?.isError,
              details: partialResult?.details,
            });
            return next;
          });
        }
        const progress = name === CODEMODE_TOOL_NAME
          ? getCodemodeProgress(event.partialResult)
          : getToolExecutionProgress(event.partialResult);
        setAgentPhase((prev) => {
          const tools = prev?.kind === "running_tools" ? [...prev.tools] : [];
          const existing = tools.find((tool) => tool.id === id);
          const updated = {
            id,
            name: name || existing?.name || "tool",
            progress: progress ?? existing?.progress,
          };
          return {
            kind: "running_tools",
            tools: [...tools.filter((tool) => tool.id !== id), updated],
          };
        });
        break;
      }
      case "tool_execution_end": {
        if (isNestedToolExecutionEvent(event)) break;
        const id = event.toolCallId;
        onToolEnd?.(event.toolName);
        const endedAt = performance.now();
        setToolClocks((prev) => applyToolClockEvent(prev, event, endedAt));
        const result = toolResultFromExecutionEnd(event);
        setActiveToolResults((prev) => {
          if (!result && !prev.has(id)) return prev;
          const next = new Map(prev);
          if (result) next.set(id, result);
          else next.delete(id);
          return next;
        });
        setAgentPhase((prev) => {
          if (prev?.kind !== "running_tools") return prev;
          const tools = prev.tools.filter((t) => t.id !== id);
          if (tools.length === 0) return { kind: "waiting_model" };
          return { kind: "running_tools", tools };
        });
        break;
      }
      case "queue_update":
        markPromptLanded();
        setQueuedMessages({
          steering: [...event.steering],
          followUp: [...event.followUp],
        });
        break;
      case "auto_retry_start":
        setRetryInfo({ attempt: event.attempt, maxAttempts: event.maxAttempts, errorMessage: event.errorMessage });
        break;
      case "auto_retry_end":
        setRetryInfo(null);
        break;
      // A compaction's or branch summary's summarizer call failed and waits to try
      // again, on the same retry budget as a turn: pi's TUI shows the error and the
      // countdown, here the retry banner does for the wait, as for a turn's retry.
      case "summarization_retry_scheduled":
        setRetryInfo({ attempt: event.attempt, maxAttempts: event.maxAttempts, errorMessage: event.errorMessage });
        break;
      case "summarization_retry_attempt_start":
      case "summarization_retry_finished":
        setRetryInfo(null);
        break;
      case "compaction_start":
        setIsCompacting(true);
        setCompactError(null);
        setCompactResult(null);
        break;
      case "compaction_end":
        setIsCompacting(false);
        // pi sends summarization_retry_finished first; a stream down for that
        // retry missed it, and its banner would stay above an idle composer.
        setRetryInfo(null);
        if (event.errorMessage) {
          setCompactError(event.errorMessage);
          setCompactResult(null);
        } else if (!event.aborted) {
          setCompactResult(readCompactResult(event.result, event.reason ?? "auto"));
          if (sessionIdRef.current) {
            loadSession(sessionIdRef.current);
            // What is left is unknown until the next reply; the old figure is not it.
            void refreshContextUsage(sessionIdRef.current);
          }
        }
        break;
      case "bash_output": {
        // The wrapper's snapshot of a running `!` command's output tail.
        const output = event.output;
        if (!bashRunningRef.current || typeof output !== "string") break;
        // A slow stream may still carry the previous command's last snapshot.
        setPendingBash((pending) => (
          pending && !pending.result && pending.command === event.command ? { ...pending, liveOutput: output } : pending
        ));
        break;
      }
      case "editor_paste":
        if (typeof event.text === "string") scope.chatInputRef?.current?.pasteText(stripAnsi(event.text));
        break;
      case "extension_footer":
        applyExtensionDisplays({ extensionFooter: event.lines });
        break;
      case "extension_header":
        applyExtensionDisplays({ extensionHeader: event.lines });
        break;
      case "extension_ui_request":
        handleExtensionUiRequest(event);
        break;
      case "extension_ui_closed":
        removeExtensionDialog(event.id);
        break;
    }
  }, [addNotice, applyExtensionDisplays, applyLiveUsage, cancelEventStreamGrace, closeEvents, dispatch, extensionUiConnected, handleExtensionUiRequest, loadSession, markPromptLanded, notifyPromptStage, onAgentEnd, onSessionEnded, onSessionForked, onToolEnd, scope.chatInputRef, onStreamOutput, refreshContextUsage, removeExtensionDialog, scheduleEventStreamClose, settleUiStage, syncLiveModel, agentRunningRef, bashRunningRef, contextUsageRequestIdRef, deliveredUserMessageRef, endedSessionRef, idleMessageReadsRef, invalidateSessionReads, optimisticUserMessageKeyRef, optimisticUserMessageRef, promptRunIdRef, readsBeforeRunEndRef, rpcPromptPendingRef, sdkAgentActiveRef, sessionHookMountedRef, sessionIdRef, sessionReadSeqRef, setActiveToolResults, setAgentPhase, setAgentRunning, setCompactError, setCompactResult, setIsCompacting, setLiveUserEntryIds, setMessages, setPendingBash, setQueuedMessages, setRetryInfo, setSystemPrompt, setToolClocks]);
  handleAgentEventRef.current = handleAgentEvent;
}

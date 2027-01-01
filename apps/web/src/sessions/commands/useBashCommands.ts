import { useCallback, useEffect } from "react";
import { AgentCommandError, EXTENSION_REPORTED_CODE, sendAgentCommand } from "@web/client/agent-client";
import type { SessionScope, PendingBash, RecalledPrompts } from "../session-types";
import type { useRunState } from "../lifecycle/useRunState";
import type { useSessionBindings } from "../lifecycle/useSessionBindings";
import type { useEventConnection } from "../stream/useEventConnection";
import type { useSessionPreset } from "../preferences/useSessionPreset";
import type { useHistoryDraft } from "../history/useHistoryDraft";
import type { useSessionHistory } from "../history/useSessionHistory";
import type { useNewSession } from "../lifecycle/useNewSession";
import type { useSessionReconciliation } from "../stream/useSessionReconciliation";

export function useBashCommands({ scope, run, bindings, connection, presets, edits, reads, creation, reconciliation }: {
  scope: SessionScope;
  run: ReturnType<typeof useRunState>;
  bindings: ReturnType<typeof useSessionBindings>;
  connection: ReturnType<typeof useEventConnection>;
  presets: ReturnType<typeof useSessionPreset>;
  edits: ReturnType<typeof useHistoryDraft>;
  reads: ReturnType<typeof useSessionHistory>;
  creation: ReturnType<typeof useNewSession>;
  reconciliation: ReturnType<typeof useSessionReconciliation>;
}) {
  const { session } = scope;
  const { agentRunning, setBashRunning, pendingBash, setPendingBash, addNotice, setQueuedMessages } = run;
  const {
    sessionIdRef, agentRunningRef, bashRunningRef, deferredBashReadSeqRef, executeBashRef, sessionReadSeqRef,
  } = bindings;
  const { ensureEventsConnected } = connection;
  const { composerDraftKey } = presets;
  const { restoreSubmission } = edits;
  const { loadSession } = reads;
  const { promoteNewSession, ensureNewSession } = creation;
  const { idleReadAfterBashRef, idleMessageReadsRef } = reconciliation;

  const executeBash = useCallback(async (command: string, excludeFromContext: boolean) => {
    if (bashRunningRef.current) return;
    const inputText = `${excludeFromContext ? "!!" : "!"}${command}`;
    bashRunningRef.current = true;
    const startedAt = Date.now();
    setPendingBash({ command, excludeFromContext, startedAt });
    setBashRunning(true);
    let deferred: PendingBash | null = null;
    try {
      const sid = sessionIdRef.current ?? session?.id ?? await ensureNewSession();
      if (!sid) throw new Error("Unable to create a session for the shell command");
      // A `user_bash` handler's dialog (ctx.ui.confirm…) reaches the page only
      // through the stream, which a fresh composer has not opened yet. The
      // output streams through it too; without one it comes at the end.
      await ensureEventsConnected(sid).catch(() => {});
      const result = await sendAgentCommand<PendingBash["result"]>(sid, {
        type: "bash",
        command,
        excludeFromContext,
      });
      if (agentRunningRef.current && result) {
        // pi writes it once the run ends; the card shows the output until then.
        deferred = { command, excludeFromContext, startedAt, result };
        // Only a read started after this one may take the card away.
        deferredBashReadSeqRef.current = sessionReadSeqRef.current;
      } else {
        await loadSession(sid);
        promoteNewSession(1, inputText);
      }
    } catch (e) {
      console.error("Failed to execute shell command:", e);
      // A handler's error showed already, as the runner's extension_error.
      if (!(e instanceof AgentCommandError && e.code === EXTENSION_REPORTED_CODE)) {
        addNotice({ type: "error", message: e instanceof Error ? e.message : String(e) });
      }
      restoreSubmission(inputText, undefined, composerDraftKey);
    } finally {
      bashRunningRef.current = false;
      setPendingBash(deferred);
      setBashRunning(false);
      const idleRead = idleReadAfterBashRef.current;
      idleReadAfterBashRef.current = null;
      if (idleRead) idleMessageReadsRef.current?.(idleRead);
    }
  }, [addNotice, composerDraftKey, ensureEventsConnected, ensureNewSession, loadSession, promoteNewSession, restoreSubmission, session, agentRunningRef, bashRunningRef, deferredBashReadSeqRef, idleMessageReadsRef, idleReadAfterBashRef, sessionIdRef, sessionReadSeqRef, setBashRunning, setPendingBash]);
  executeBashRef.current = executeBash;

  // A `!` result held for the run's end (`PendingBash.result`): pi wrote it before the run
  // settled, so a read started now has it and the card goes (`afterRun`). A fresh read:
  // prompt_done and finishPromptWithoutStream() read before they settle, and any read
  // would join the one agent_end started while the run went on.
  const heldBashResult = pendingBash?.result;
  useEffect(() => {
    if (agentRunning || !heldBashResult) return;
    const sid = sessionIdRef.current;
    if (sid) void loadSession(sid, false, false, { force: true });
  }, [agentRunning, heldBashResult, loadSession, sessionIdRef]);

  /** Recall's and Stop's queued texts and images, back in the composer. */
  const restoreRecalledPrompts = useCallback((recalled: RecalledPrompts | null | undefined) => {
    const text = [...(recalled?.steering ?? []), ...(recalled?.followUp ?? [])].join("\n\n");
    if (recalled?.images?.length) restoreSubmission(text, recalled.images, composerDraftKey);
    else if (text) scope.chatInputRef?.current?.prependText(text);
  }, [composerDraftKey, scope.chatInputRef, restoreSubmission]);

  const handleAbort = useCallback(async () => {
    const sid = sessionIdRef.current;
    if (!sid) return;
    // Beside a run, Stop stops the run first, as Esc does in pi's TUI; the command next.
    if (bashRunningRef.current && !agentRunningRef.current) {
      try {
        await sendAgentCommand(sid, { type: "abort_bash" });
      } catch (e) {
        console.error("Failed to abort bash:", e);
      }
      return;
    }
    try {
      // Stop takes the queued messages back for the composer, as Esc does in pi's TUI,
      // with the prompts parked behind a compaction (and their images), as Recall does.
      const recalled = await sendAgentCommand<RecalledPrompts | null>(sid, { type: "abort" });
      // The server's queue_update only reaches us while SSE is connected; clear locally too.
      if (recalled) setQueuedMessages({ steering: [], followUp: [] });
      restoreRecalledPrompts(recalled);
    } catch (e) {
      console.error("Failed to abort:", e);
    }
  }, [restoreRecalledPrompts, agentRunningRef, bashRunningRef, sessionIdRef, setQueuedMessages]);

  return { restoreRecalledPrompts, handleAbort };
}

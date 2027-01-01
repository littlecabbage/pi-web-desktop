import { useCallback } from "react";
import { AgentCommandError, isPromptRejectedError, sendAgentCommand } from "@web/client/agent-client";
import { setPreferredToolPreset } from "@web/sessions/preferences/tool-preset-preference";
import { getToolNamesForPreset, type ToolPreset } from "@pi-web-desktop/contracts/tool-presets";
import type { AgentStateResponse, AttachedImage, RecalledPrompts } from "../session-types";
import type { useRunState } from "../lifecycle/useRunState";
import type { useSessionBindings } from "../lifecycle/useSessionBindings";
import type { useModelBindings } from "../lifecycle/useModelBindings";
import type { useEventConnection } from "../stream/useEventConnection";
import type { useSessionPreset } from "../preferences/useSessionPreset";
import type { useHistoryDraft } from "../history/useHistoryDraft";
import type { useSessionHistory } from "../history/useSessionHistory";
import type { useSlashCommands } from "../commands/useSlashCommands";
import type { useSendRecovery } from "../recovery/useSendRecovery";
import type { useBashCommands } from "../commands/useBashCommands";

export function usePromptQueue({ run, bindings, selection, connection, presets, edits, reads, slash, recovery, bash }: {
  run: ReturnType<typeof useRunState>;
  bindings: ReturnType<typeof useSessionBindings>;
  selection: ReturnType<typeof useModelBindings>;
  connection: ReturnType<typeof useEventConnection>;
  presets: ReturnType<typeof useSessionPreset>;
  edits: ReturnType<typeof useHistoryDraft>;
  reads: ReturnType<typeof useSessionHistory>;
  slash: ReturnType<typeof useSlashCommands>;
  recovery: ReturnType<typeof useSendRecovery>;
  bash: ReturnType<typeof useBashCommands>;
}) {
  const { setPromptMissingCwd, setSystemPrompt, addNotice, setQueuedMessages } = run;
  const {
    sessionIdRef, dropExtensionUiRequests, applyExtensionDisplays, sessionPropIdRef, sessionToolsPinnedRef,
    ensuringNewSessionRef,
  } = bindings;
  const { sessionHookMountedRef, syncLiveModel } = selection;
  const { maintainEventsConnected, closeEvents, cancelEventStreamGrace } = connection;
  const { setToolPresetState, presetProjectKeyRef, pickedToolPresetRef, composerDraftKey } = presets;
  const { restoreSubmission, editEntryId } = edits;
  const { loadTools } = reads;
  const { clearSlashCommands } = slash;
  const { addUnconfirmedSendNotice } = recovery;
  const { restoreRecalledPrompts } = bash;

  // Let AgentSession.prompt decide atomically whether to queue against the
  // current run or start a new turn if it settled while the request was in
  // flight. Direct steer/followUp calls can strand a message in an idle queue.
  const sendStreamingPrompt = useCallback(async (
    message: string,
    behavior: "steer" | "followUp",
    images?: AttachedImage[],
  ) => {
    const sid = sessionIdRef.current;
    const restore = () => restoreSubmission(message, images, composerDraftKey);
    // A pending history edit must branch when sent, never join the current run.
    if (editEntryId) {
      restore();
      return;
    }
    if (!sid) {
      restore();
      addNotice({ type: "error", message: "No active session for the queued message" });
      return;
    }
    const piImages = images?.map((img) => ({ type: "image" as const, data: img.data, mimeType: img.mimeType }));
    try {
      await sendAgentCommand(sid, {
        type: "prompt",
        message,
        streamingBehavior: behavior,
        ...(piImages?.length ? { images: piImages } : {}),
      });
    } catch (e) {
      console.error("Failed to submit streaming prompt:", e);
      restore();
      // A transport failure after dispatch is ambiguous: the server may have
      // accepted the queued prompt before the response was lost, so the notice
      // says the send is unconfirmed instead of failed (#1432).
      if (e instanceof AgentCommandError && e.missingCwd) {
        setPromptMissingCwd(e.missingCwd);
        return;
      }
      if (isPromptRejectedError(e)) addNotice({ type: "error", message: e.message });
      else addUnconfirmedSendNotice();
    }
  }, [addNotice, addUnconfirmedSendNotice, composerDraftKey, editEntryId, restoreSubmission, sessionIdRef, setPromptMissingCwd]);

  const handleSteer = useCallback(async (message: string, images?: AttachedImage[]) => {
    await sendStreamingPrompt(message, "steer", images);
  }, [sendStreamingPrompt]);

  const handlePromptWithStreamingBehavior = useCallback(async (
    message: string,
    behavior: "steer" | "followUp",
    images?: AttachedImage[],
  ) => {
    await sendStreamingPrompt(message, behavior, images);
  }, [sendStreamingPrompt]);

  const handleFollowUp = useCallback(async (message: string, images?: AttachedImage[]) => {
    await sendStreamingPrompt(message, "followUp", images);
  }, [sendStreamingPrompt]);

  const handleAbortCompaction = useCallback(async () => {
    const sid = sessionIdRef.current;
    if (!sid) return;
    try {
      await sendAgentCommand(sid, { type: "abort_compaction" });
    } catch (e) {
      console.error("Failed to abort compaction:", e);
    }
  }, [sessionIdRef]);

  const handleRecallQueue = useCallback(async () => {
    const sid = sessionIdRef.current;
    if (!sid) return;
    try {
      const result = await sendAgentCommand<RecalledPrompts>(sid, { type: "clear_queue" });
      // clearQueue also emits an empty queue_update, but that only reaches us
      // while SSE is connected — clear locally so idle recalls update the UI.
      setQueuedMessages({ steering: [], followUp: [] });
      restoreRecalledPrompts(result);
    } catch (e) {
      console.error("Failed to recall queued messages:", e);
      addNotice({ type: "error", message: "Failed to recall queued messages" });
    }
  }, [addNotice, restoreRecalledPrompts, sessionIdRef, setQueuedMessages]);

  const handleToolPresetChange = useCallback(async (preset: ToolPreset) => {
    const toolNames = getToolNamesForPreset(preset);
    pickedToolPresetRef.current = preset;
    if (presetProjectKeyRef.current) setPreferredToolPreset(presetProjectKeyRef.current, preset);
    setToolPresetState(preset);
    const sid = sessionIdRef.current ?? await ensuringNewSessionRef.current;
    if (!sid) {
      sessionToolsPinnedRef.current = toolNames !== undefined;
      return;
    }
    try {
      // Omitting toolNames retracts the session's pin so it follows the configured
      // defaults again; the server rebuilds the session to resolve them.
      const result = await sendAgentCommand<{ sessionId?: string; recreated?: boolean }>(sid, {
        type: "set_tools",
        ...(toolNames !== undefined ? { toolNames } : {}),
      });
      sessionToolsPinnedRef.current = toolNames !== undefined;
      const activeSessionId = result?.sessionId ?? sid;
      if (activeSessionId !== sid || result?.recreated) {
        cancelEventStreamGrace();
        closeEvents("set_tools");
        // The old wrapper cancels its pending extension UI only after its stream has
        // closed, so those close events never arrive; drop the requests here instead
        // of leaving them queued in front of the new wrapper's.
        dropExtensionUiRequests();
        sessionIdRef.current = activeSessionId;
        if (result?.recreated && sessionPropIdRef.current === activeSessionId) {
          maintainEventsConnected(activeSessionId);
        }
      }
      clearSlashCommands();
      applyExtensionDisplays({ extensionStatuses: [], extensionWidgets: [], extensionFooter: null, extensionHeader: null });
      const [state] = await Promise.all([
        sendAgentCommand<AgentStateResponse>(activeSessionId, { type: "get_state" }),
        loadTools(activeSessionId),
      ]);
      if (sessionHookMountedRef.current && sessionIdRef.current === activeSessionId) {
        setSystemPrompt(state.systemPrompt ?? "");
        syncLiveModel(state);
        // A tool change that kept the wrapper kept its extensions' displays too, and no event
        // will repeat them: the cleared ones come back from the state.
        applyExtensionDisplays(state);
      }
    } catch (e) {
      console.error("Failed to set tools:", e);
    }
  }, [applyExtensionDisplays, cancelEventStreamGrace, clearSlashCommands, closeEvents, dropExtensionUiRequests, loadTools, maintainEventsConnected, setToolPresetState, syncLiveModel, ensuringNewSessionRef, pickedToolPresetRef, presetProjectKeyRef, sessionHookMountedRef, sessionIdRef, sessionPropIdRef, sessionToolsPinnedRef, setSystemPrompt]);

  return {
    handleSteer, handlePromptWithStreamingBehavior, handleFollowUp, handleAbortCompaction, handleRecallQueue,
    handleToolPresetChange,
  };
}

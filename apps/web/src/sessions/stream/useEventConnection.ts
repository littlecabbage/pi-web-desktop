import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import { useSessionEventStream, type EventStreamGraceCheck } from "./useSessionEventStream";
import { useRef } from "react";
import { agentStatusUrl } from "@web/client/agent-client";
import { runStatePhase } from "@web/sessions/stream/chat-phase-label";
import type { SessionScope, AgentStateResponse } from "../session-types";
import type { useRunState } from "../lifecycle/useRunState";
import type { useSessionBindings } from "../lifecycle/useSessionBindings";
import type { useModelBindings } from "../lifecycle/useModelBindings";

export function useEventConnection({ scope, run, bindings, selection }: {
  scope: SessionScope;
  run: ReturnType<typeof useRunState>;
  bindings: ReturnType<typeof useSessionBindings>;
  selection: ReturnType<typeof useModelBindings>;
}) {
  const { session, onDebugSnapshotReaderChange } = scope;
  const { agentRunning, setAgentRunning, bashRunning, isCompacting, setIsCompacting, setAgentPhase } = run;
  const {
    isCompactingRef, extensionUiCountRef, sessionIdRef, openExtensionUiCount, endedSessionRef,
    sessionPropIdRef, agentRunningRef, sdkAgentActiveRef, rpcPromptPendingRef, bashRunningRef,
    handleAgentEventRef,
  } = bindings;
  const { sessionHookMountedRef, syncLiveModel } = selection;

  // What the end of a left session's stream grace finds (useSessionEventStream):
  // a run under way shows here and keeps the stream; a compaction checks again.
  const checkGraceEnd = async (sid: string, isCurrent: () => boolean): Promise<EventStreamGraceCheck> => {
    const res = await fetch(agentStatusUrl(sid));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json() as { running?: boolean; state?: AgentStateResponse };
    if (!isCurrent()) return "keep";
    const state = data.state;
    syncLiveModel(state);
    if (data.running && state && (state.isStreaming || state.isPromptRunning)) {
      sdkAgentActiveRef.current = Boolean(state.isStreaming);
      rpcPromptPendingRef.current = Boolean(state.isPromptRunning);
      agentRunningRef.current = true;
      setAgentRunning(true);
      setAgentPhase((prev) => runStatePhase(prev, Boolean(state.isStreaming)));
      return "keep";
    }
    if (data.running && state?.isCompacting) {
      setIsCompacting(true);
      return "poll";
    }
    return "close";
  };
  const readAfterReattachRef = useRef<(sid: string) => void>(() => {});
  const {
    ensureEventsConnected, maintainEventsConnected, closeEvents,
    cancelEventStreamGrace, scheduleEventStreamClose, withSessionStartStream, readAgain,
  } = useSessionEventStream({
    selectedSessionId: session?.id,
    idle: !agentRunning && !bashRunning && !isCompacting && openExtensionUiCount === 0,
    sessionIdRef,
    sessionPropIdRef,
    endedSessionRef,
    sessionHookMountedRef,
    agentRunningRef,
    bashRunningRef,
    isCompactingRef,
    extensionUiCountRef,
    onEvent: (event) => handleAgentEventRef.current?.(event),
    checkGraceEnd,
    onReattached: (sid) => readAfterReattachRef.current(sid),
    onDebugSnapshotReaderChange,
  });

  return {
    maintainEventsConnected, closeEvents, readAgain, withSessionStartStream, scheduleEventStreamClose,
    cancelEventStreamGrace, ensureEventsConnected, readAfterReattachRef,
  };
}

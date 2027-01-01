import { useSessionModels } from "../useSessionModels";
import { useRef } from "react";
import type { AgentMessage } from "@pi-web-desktop/session-content/types";
import type { SessionScope, SessionData, SessionLoad } from "../session-types";
import type { useHistoryState } from "../history/useHistoryState";
import type { useRunState } from "./useRunState";
import type { useSessionBindings } from "./useSessionBindings";

export function useModelBindings({ scope, records, run, bindings }: {
  scope: SessionScope;
  records: ReturnType<typeof useHistoryState>;
  run: ReturnType<typeof useRunState>;
  bindings: ReturnType<typeof useSessionBindings>;
}) {
  const { session, newSessionCwd, modelsRefreshKey, isReadingHistory, isNew, initialChoices } = scope;
  const { data, activeLeafId, messages, entryIds, historyCursor, hasEarlierMessages, earlierTurnCount } = records;
  const { promptMissingCwd, isCompacting, addNotice } = run;
  const {
    isCompactingRef, extensionUiCountRef, sessionIdRef, openExtensionUiCount, sessionPropIdRef,
    agentRunningRef, bashRunningRef, ensuringNewSessionRef,
  } = bindings;

  const draftKeyAliasesRef = useRef(new Map<string, string>());
  const sessionHookMountedRef = useRef(true);
  // Set once loadSession exists below: a model switch reloads the session.
  const loadSessionRef = useRef<(sid: string, showLoading?: boolean, includeState?: boolean) => Promise<unknown>>(async () => false);
  const {
    modelNames, modelList, modelsListed, modelError, modelsMissingCwd, modelScopeWarnings, isModelScopeActive, allModelList,
    modelThinkingLevels, modelThinkingLevelMaps, newSessionModel, newSessionThinkingLevel,
    newSessionDefaultModel, savedDefaultThinkingLevel, displayModel, displayThinkingLevel, modelSwitching,
    newSessionModelOverrideRef, thinkingLevelOverrideRef, modelPicksRef,
    setPendingModel, syncLiveModel, applySessionRead, applyNewSessionStartState,
    loadModels, loadAllModels, handleModelChange, handleSetDefaultModel, handleThinkingLevelChange, handleSetDefaultThinkingLevel,
  } = useSessionModels({
    isNew,
    session,
    newSessionCwd,
    context: data
      ? { model: data.context.model, thinkingLevel: data.context.thinkingLevel, messageCount: data.context.messages.length }
      : undefined,
    initialChoices,
    modelsRefreshKey,
    onNewSessionChoicesChange: scope.onNewSessionChoicesChange,
    addNotice,
    sessionIdRef,
    ensuringNewSessionRef,
    agentRunningRef,
    bashRunningRef,
    sessionHookMountedRef,
    loadSessionRef,
  });
  const missingCwd = promptMissingCwd ?? modelsMissingCwd;
  // In-flight session reads, keyed by session id (or force:<id> for fresh reads).
  const loadFlightsRef = useRef(new Map<string, Promise<SessionLoad>>());
  // Latest settled view state, readable from the unmount cleanup without
  // re-subscribing it. Assigned every render like sessionPropIdRef below.
  const dataRef = useRef<SessionData | null>(null);
  const messagesRef = useRef<AgentMessage[]>([]);
  const entryIdsRef = useRef<string[]>([]);
  // The server revision of the history window on screen: a cache restore or an
  // applied read sets it. The view cache can hold a snapshot this chat never
  // showed (a sidebar read-ahead landing after the chat mounted), so a read is
  // compared against this, not against the cache.
  const shownRevisionRef = useRef<{ sid: string; revision: string } | null>(null);
  const activeLeafIdRef = useRef<string | null>(null);
  const historyCursorRef = useRef<string | null>(null);
  const hasEarlierMessagesRef = useRef(false);
  const earlierTurnCountRef = useRef(0);

  sessionPropIdRef.current = session?.id ?? null;
  dataRef.current = data;
  messagesRef.current = messages;
  entryIdsRef.current = entryIds;
  activeLeafIdRef.current = activeLeafId;
  historyCursorRef.current = historyCursor;
  hasEarlierMessagesRef.current = hasEarlierMessages;
  earlierTurnCountRef.current = earlierTurnCount;
  const isReadingHistoryRef = useRef(isReadingHistory);
  isReadingHistoryRef.current = isReadingHistory;
  isCompactingRef.current = isCompacting;
  extensionUiCountRef.current = openExtensionUiCount;

  return {
    sessionHookMountedRef, syncLiveModel, draftKeyAliasesRef, loadSessionRef, modelPicksRef, loadFlightsRef,
    applySessionRead, dataRef, messagesRef, entryIdsRef, shownRevisionRef, historyCursorRef,
    hasEarlierMessagesRef, earlierTurnCountRef, isReadingHistoryRef, newSessionModelOverrideRef,
    thinkingLevelOverrideRef, setPendingModel, applyNewSessionStartState, activeLeafIdRef, newSessionModel,
    missingCwd, loadModels, modelNames, modelList, modelsListed, modelError, modelScopeWarnings,
    isModelScopeActive, allModelList, modelThinkingLevels, modelThinkingLevelMaps, newSessionThinkingLevel,
    newSessionDefaultModel, savedDefaultThinkingLevel, displayModel, displayThinkingLevel, modelSwitching,
    loadAllModels, handleModelChange, handleSetDefaultModel, handleThinkingLevelChange,
    handleSetDefaultThinkingLevel,
  };
}

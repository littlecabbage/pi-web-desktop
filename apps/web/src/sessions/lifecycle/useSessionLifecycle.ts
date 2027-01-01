import { useCallback, useRef, useEffect, useLayoutEffect } from "react";
import {
  deleteSessionViewSnapshot,
  getSessionViewSnapshot,
  setSessionViewSnapshot,
  snapshotCoversLoadedEntries,
} from "@web/client/session-view-cache";
import { clearDraft } from "@web/storage/draft-store";
import { runStatePhase } from "@web/sessions/stream/chat-phase-label";
import type { SessionScope, SessionData, LoadedAgentState } from "../session-types";
import { normalizeQueuedMessages } from "../queue/queued-messages";
import type { useHistoryState } from "../history/useHistoryState";
import type { useRunState } from "./useRunState";
import type { useSessionBindings } from "./useSessionBindings";
import type { useModelBindings } from "./useModelBindings";
import type { useEventConnection } from "../stream/useEventConnection";
import type { useSessionHistory } from "../history/useSessionHistory";
import type { useSlashCommands } from "../commands/useSlashCommands";
import type { useSendRecovery } from "../recovery/useSendRecovery";
import type { useHistoryNavigation } from "../history/useHistoryNavigation";

export function useSessionLifecycle({ scope, records, run, bindings, selection, connection, reads, slash, recovery, navigation }: {
  scope: SessionScope;
  records: ReturnType<typeof useHistoryState>;
  run: ReturnType<typeof useRunState>;
  bindings: ReturnType<typeof useSessionBindings>;
  selection: ReturnType<typeof useModelBindings>;
  connection: ReturnType<typeof useEventConnection>;
  reads: ReturnType<typeof useSessionHistory>;
  slash: ReturnType<typeof useSlashCommands>;
  recovery: ReturnType<typeof useSendRecovery>;
  navigation: ReturnType<typeof useHistoryNavigation>;
}) {
  const {
    session, newSessionDraftKey, onBranchDataChange, onSystemPromptChange, onSystemInfoLoaderChange, isNew,
  } = scope;
  const {
    data, setData, setLoading, setError, activeLeafId, setActiveLeafId, messages, setMessages, setEntryIds,
    setHistoryCursor, setHasEarlierMessages, setEarlierTurnCount,
  } = records;
  const {
    dispatch, agentRunning, setAgentRunning, bashRunning, setBashRunning, contextUsage,
    contextUsageRequestIdRef, contextUsageAppliedIdRef, systemPrompt, setSystemPrompt, isCompacting,
    setIsCompacting, compactResult, setCompactResult, setAgentPhase, setSessionStatsOverride,
    setQueuedMessages,
  } = run;
  const {
    sessionIdRef, applyExtensionDisplays, agentRunningRef, sdkAgentActiveRef, rpcPromptPendingRef,
    bashRunningRef, bashRecoveryIdRef, newSessionPromotedRef, promptRunIdRef,
  } = bindings;
  const {
    sessionHookMountedRef, dataRef, messagesRef, entryIdsRef, shownRevisionRef, activeLeafIdRef,
    historyCursorRef, hasEarlierMessagesRef, earlierTurnCountRef,
  } = selection;
  const { readAfterReattachRef, closeEvents, cancelEventStreamGrace } = connection;
  const { loadSession, loadTools } = reads;
  const { loadSystemInfo } = slash;
  const { releaseUnconfirmedSendRef, waitForPromptSettlement, waitForBashSettlement } = recovery;
  const { handleLeafChange } = navigation;

  // What a session read with its state (`loadSession(…, includeState)`) says is
  // under way on the server: a run or command, a `!` command, a compaction. The
  // mount and a hidden page's return show it the same way.
  const applyLoadedAgentState = useCallback((sid: string, agentState: LoadedAgentState | null) => {
    if (agentState?.running) {
      loadTools(sid);
      if (agentState.state?.isStreaming || agentState.state?.isPromptRunning) {
        sdkAgentActiveRef.current = Boolean(agentState.state.isStreaming);
        rpcPromptPendingRef.current = Boolean(agentState.state.isPromptRunning);
        agentRunningRef.current = true;
        setAgentRunning(true);
        setAgentPhase((prev) => runStatePhase(prev, agentState.state?.isStreaming === true));
        dispatch({ type: "resume" });
        if (!agentState.state.isStreaming && agentState.state.isPromptRunning) {
          void waitForPromptSettlement(sid, promptRunIdRef.current);
        }
      }
      if (agentState.state?.isBashRunning) {
        bashRunningRef.current = true;
        setBashRunning(true);
        void waitForBashSettlement(sid);
      }
    }
    if (agentState?.state) {
      if (agentState.state.isCompacting !== undefined) setIsCompacting(agentState.state.isCompacting);
      if (agentState.state.systemPrompt !== undefined) setSystemPrompt(agentState.state.systemPrompt ?? null);
      applyExtensionDisplays(agentState.state);
      if (agentState.state.queuedMessages !== undefined) setQueuedMessages(normalizeQueuedMessages(agentState.state.queuedMessages));
    }
  }, [applyExtensionDisplays, dispatch, loadTools, waitForBashSettlement, waitForPromptSettlement, agentRunningRef, bashRunningRef, promptRunIdRef, rpcPromptPendingRef, sdkAgentActiveRef, setAgentPhase, setAgentRunning, setBashRunning, setIsCompacting, setQueuedMessages, setSystemPrompt]);

  // A released stream opened again, or a dropped one reconnected
  // (useSessionEventStream): read what it missed, shown as the mount shows it.
  readAfterReattachRef.current = (sid: string) => {
    void loadSession(sid, false, true).then((load) => {
      if (!sessionHookMountedRef.current || sessionIdRef.current !== sid) return;
      const agentState = load.status === "loaded" ? load.agentState : null;
      applyLoadedAgentState(sid, agentState);
      // A run that settled while the stream was down sent its end to nobody:
      // confirm with a fresh status read, then settle it as a missed end would.
      const live = agentState?.running && (agentState.state?.isStreaming || agentState.state?.isPromptRunning);
      if (load.status === "loaded" && !live && agentRunningRef.current) void waitForPromptSettlement(sid, promptRunIdRef.current);
    });
  };

  // A cached view is restored before the first paint. In a layout effect: a
  // passive one runs after the browser painted the "Loading session..." frame
  // whenever the mount did not come from a discrete event (a sidebar pick that
  // waited for its read, apps/web/src/client/session-view-prefetch.ts; a restore). Only the
  // settled history fields are restored — no streaming, queue, or run state —
  // and the background read below remains authoritative.
  const restoredFromCacheRef = useRef(false);
  useLayoutEffect(() => {
    if (!session) return;
    sessionIdRef.current = session.id;
    const cached = getSessionViewSnapshot(session.id);
    if (!cached) return;
    restoredFromCacheRef.current = true;
    shownRevisionRef.current = { sid: session.id, revision: cached.revision };
    setData({
      sessionId: session.id,
      filePath: "",
      totalActiveMs: cached.totalActiveMs ?? 0,
      tree: cached.summaryTree as SessionData["tree"],
      leafId: cached.leafId,
      ...(cached.labels ? { labels: cached.labels } : {}),
      context: {
        messages: cached.messages,
        entryIds: cached.entryIds,
        oldestEntryId: cached.oldestEntryId,
        hasMore: cached.hasMore,
        turnsBefore: cached.turnsBefore,
        thinkingLevel: cached.thinkingLevel,
        model: cached.model,
      },
      stats: cached.stats as SessionData["stats"],
    });
    activeLeafIdRef.current = cached.leafId;
    messagesRef.current = cached.messages;
    entryIdsRef.current = cached.entryIds;
    historyCursorRef.current = cached.oldestEntryId;
    hasEarlierMessagesRef.current = cached.hasMore;
    earlierTurnCountRef.current = cached.turnsBefore;
    setActiveLeafId(cached.leafId);
    setMessages(cached.messages);
    setEntryIds(cached.entryIds);
    setHistoryCursor(cached.oldestEntryId);
    setHasEarlierMessages(cached.hasMore);
    setEarlierTurnCount(cached.turnsBefore);
    setError(null);
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load session on mount
  useEffect(() => {
    sessionHookMountedRef.current = true;
    // Usage reads started before a remount are stale.
    contextUsageAppliedIdRef.current = contextUsageRequestIdRef.current;
    if (session) {
      sessionIdRef.current = session.id;
      loadSession(session.id, !restoredFromCacheRef.current, true, { force: true }).then((load) => {
        applyLoadedAgentState(session.id, load.status === "loaded" ? load.agentState : null);
      });
    }
    // Read the outgoing session's latest state at unmount, including events
    // received after the initial history request.
    const releaseSession = () => {
      sessionHookMountedRef.current = false;
      const abandonedDraftKey = isNew ? newSessionDraftKey : null;
      if (abandonedDraftKey) {
        queueMicrotask(() => {
          if (!sessionHookMountedRef.current && !newSessionPromotedRef.current) {
            clearDraft(abandonedDraftKey);
          }
        });
      }
      // Persist the settled view of the outgoing session so switching back can
      // restore it instantly. Only when the cached window still covers every
      // entry the UI has loaded (paged-in history included).
      const sid = sessionIdRef.current;
      const currentData = dataRef.current;
      if (sid && currentData && currentData.sessionId === sid && currentData.snapshotRevision) {
        const existing = getSessionViewSnapshot(sid);
        const entryIds = entryIdsRef.current;
        const coverable = !existing || snapshotCoversLoadedEntries(existing, entryIds);
        if (coverable) {
          setSessionViewSnapshot({
            sessionId: sid,
            revision: currentData.snapshotRevision,
            messages: messagesRef.current,
            entryIds: entryIdsRef.current,
            leafId: activeLeafIdRef.current,
            oldestEntryId: historyCursorRef.current,
            hasMore: hasEarlierMessagesRef.current,
            turnsBefore: earlierTurnCountRef.current,
            summaryTree: currentData.tree,
            ...(currentData.labels ? { labels: currentData.labels } : {}),
            thinkingLevel: currentData.context.thinkingLevel,
            model: currentData.context.model,
            stats: currentData.stats,
            totalActiveMs: currentData.totalActiveMs,
            loadedEntryIds: entryIdsRef.current,
          });
        } else {
          deleteSessionViewSnapshot(sid);
        }
      }
      // After the snapshot above, so the bubble of a send given back leaves it.
      releaseUnconfirmedSendRef.current();
      bashRecoveryIdRef.current += 1;
      cancelEventStreamGrace();
      closeEvents();
    };
    return releaseSession;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    onSystemPromptChange?.(systemPrompt);
  }, [systemPrompt, onSystemPromptChange]);

  useEffect(() => {
    onSystemInfoLoaderChange?.(loadSystemInfo);
    return () => onSystemInfoLoaderChange?.(null);
  }, [loadSystemInfo, onSystemInfoLoaderChange]);

  const branchSwitchLocked = agentRunning || bashRunning || isCompacting;
  useEffect(() => {
    if (!onBranchDataChange) return;
    onBranchDataChange(data?.tree ?? [], activeLeafId, handleLeafChange, branchSwitchLocked, data?.labels);
  }, [data?.tree, data?.labels, activeLeafId, handleLeafChange, branchSwitchLocked, onBranchDataChange]);

  useEffect(() => {
    if (!compactResult) return;
    const t = setTimeout(() => setCompactResult(null), 6000);
    return () => clearTimeout(t);
  }, [compactResult, setCompactResult]);

  useEffect(() => {
    setSessionStatsOverride(null);
  }, [messages.length, contextUsage?.tokens, contextUsage?.percent, contextUsage?.contextWindow, setSessionStatsOverride]);
}

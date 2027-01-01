import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import { useCallback } from "react";
import { sendAgentCommand } from "@web/client/agent-client";
import { deleteSessionViewSnapshot, getSessionViewSnapshot, setSessionViewSnapshot } from "@web/client/session-view-cache";
import { sessionViewReadUrl, snapshotOfSessionRead } from "@web/client/session-view-prefetch";
import { fromLoadedStart, VISIBLE_PAGE_SIZE } from "@web/sessions/history/chat-lazy-load";
import { CONFIGURED_TOOL_PRESET, getPresetFromToolNames, getPresetFromTools, type ToolEntry } from "@pi-web-desktop/contracts/tool-presets";
import { carryMessageKeys } from "@web/sessions/stream/message-keys";
import type { SessionScope, SessionData, LoadedAgentState, SessionLoad } from "../session-types";
import { normalizeQueuedMessages } from "../queue/queued-messages";
import type { useHistoryState } from "./useHistoryState";
import type { useRunState } from "../lifecycle/useRunState";
import type { useSessionBindings } from "../lifecycle/useSessionBindings";
import type { useModelBindings } from "../lifecycle/useModelBindings";
import type { useEventConnection } from "../stream/useEventConnection";
import type { useSessionPreset } from "../preferences/useSessionPreset";
import type { useSessionContext } from "./useSessionContext";

export function useSessionHistory({ scope, records, run, bindings, selection, connection, presets, usage }: {
  scope: SessionScope;
  records: ReturnType<typeof useHistoryState>;
  run: ReturnType<typeof useRunState>;
  bindings: ReturnType<typeof useSessionBindings>;
  selection: ReturnType<typeof useModelBindings>;
  connection: ReturnType<typeof useEventConnection>;
  presets: ReturnType<typeof useSessionPreset>;
  usage: ReturnType<typeof useSessionContext>;
}) {
  const { onSystemToolsChange } = scope;
  const {
    setData, setLoading, setError, setActiveLeafId, setMessages, setEntryIds, setMessageKeyAliases,
    setLiveUserEntryIds, setHistoryCursor, setHasEarlierMessages, setEarlierTurnCount,
  } = records;
  const { setPendingBash, contextUsageRequestIdRef, setSystemPrompt, setQueuedMessages } = run;
  const {
    sessionIdRef, applyExtensionDisplays, sessionToolsPinnedRef, agentRunningRef, deferredBashReadSeqRef,
    promptRunIdRef, sessionReadSeqRef, readsBeforeRunEndRef, lastReadContextRef,
  } = bindings;
  const {
    sessionHookMountedRef, loadSessionRef, syncLiveModel, applySessionRead, loadFlightsRef, dataRef,
    messagesRef, entryIdsRef, shownRevisionRef, historyCursorRef, hasEarlierMessagesRef, earlierTurnCountRef,
    isReadingHistoryRef,
  } = selection;
  const { maintainEventsConnected, closeEvents, readAgain } = connection;
  const { setToolPresetState } = presets;
  const { applyLiveUsage, rereadAfterRunEnd } = usage;

  const loadSession = useCallback(async (sid: string, showLoading = false, includeState = false, options?: { force?: boolean }) => {
    // Single-flight: concurrent reads for the same session (mount + SSE settle +
    // reconcile) share one request unless the caller forces a fresh read.
    const flightKey = options?.force ? `force:${sid}` : sid;
    const inflight = options?.force ? undefined : loadFlightsRef.current.get(flightKey);
    if (inflight) return inflight;
  const flight = (async (): Promise<SessionLoad> => {
    let messagesLoaded = false;
    let answered = false;
    const readSeq = ++sessionReadSeqRef.current;
    // pi writes a `!` result held during a run before the run settles: a read
    // started once the run is over has it, and the card that showed it goes.
    const afterRun = !agentRunningRef.current;
    try {
      if (showLoading) setLoading(true);
      // For a reader up in the history the read goes below what is loaded (fromLoadedStart()), so it
      // must reach back past what a run added since: messages with no entry id yet. A window counts
      // user and assistant messages only.
      const added = isReadingHistoryRef.current?.()
        ? messagesRef.current.slice(entryIdsRef.current.length).filter(({ role }) => role === "user" || role === "assistant").length
        : 0;
      const res = await fetch(sessionViewReadUrl(sid, options?.force, added ? VISIBLE_PAGE_SIZE + added : undefined));
      if (res.status === 404) {
        if (showLoading) {
          setData(null);
          setActiveLeafId(null);
          setMessages([]);
          setEntryIds([]);
          setHistoryCursor(null);
          setHasEarlierMessages(false);
          setEarlierTurnCount(0);
          setError(null);
          shownRevisionRef.current = null;
        }
        deleteSessionViewSnapshot(sid);
        return { status: "missing" };
      }
      if (!res.ok) {
        // Above 500 a proxy says that the server behind it does not answer.
        answered = res.status <= 500;
        throw new Error(`HTTP ${res.status}`);
      }
      const d = await res.json() as SessionData;
      answered = true;
      if (sessionIdRef.current !== sid) return { status: "stale" };
      // A run ended while this read was out: its snapshot lacks the run's last
      // messages, so read again rather than show it.
      if (readSeq <= readsBeforeRunEndRef.current) return await rereadAfterRunEnd(sid, showLoading, includeState);
      if ((lastReadContextRef.current?.seq ?? 0) < readSeq) {
        lastReadContextRef.current = { sid, seq: readSeq, messages: d.context.messages, entryIds: d.context.entryIds ?? [] };
      }
      // Freshness check: when the window on screen has the disk's revision,
      // keep any history the user already paged in instead of collapsing back
      // to the fresh 50-entry window. The state hooks then only need the
      // server's tree/leaf/stats — never a history reset. With new entries it
      // does collapse, so a chat left open does not grow with every run, but
      // not under a reader who scrolled up: they would lose their place.
      const cached = getSessionViewSnapshot(sid);
      const shown = shownRevisionRef.current;
      const revisionUnchanged = Boolean(
        d.snapshotRevision
        && shown?.sid === sid
        && shown.revision === d.snapshotRevision
        && entryIdsRef.current.length >= (d.context.entryIds ?? []).length,
      );
      shownRevisionRef.current = d.snapshotRevision ? { sid, revision: d.snapshotRevision } : null;
      const loaded = {
        messages: messagesRef.current,
        entryIds: entryIdsRef.current,
        oldestEntryId: historyCursorRef.current,
        hasMore: hasEarlierMessagesRef.current,
        turnsBefore: earlierTurnCountRef.current,
      };
      const view: SessionData = revisionUnchanged
        ? { ...d, context: { ...d.context, ...loaded } }
        : isReadingHistoryRef.current?.() ? { ...d, context: fromLoadedStart(d.context, loaded) } : d;
      setData(view);
      setActiveLeafId(d.leafId);
      if (revisionUnchanged) {
        // Refresh the cached snapshot with the newest leaf/tree/stats while
        // preserving the wider loaded window.
        setSessionViewSnapshot({
          sessionId: sid,
          revision: d.snapshotRevision!,
          messages: messagesRef.current,
          entryIds: entryIdsRef.current,
          leafId: d.leafId,
          oldestEntryId: historyCursorRef.current,
          hasMore: hasEarlierMessagesRef.current,
          turnsBefore: earlierTurnCountRef.current,
          summaryTree: d.treeFormat === "summary" ? d.tree : cached?.summaryTree,
          ...(d.labels ? { labels: d.labels } : {}),
          thinkingLevel: d.context.thinkingLevel,
          model: d.context.model,
          stats: d.stats,
          totalActiveMs: d.totalActiveMs,
          loadedEntryIds: entryIdsRef.current,
        });
      } else {
        const next = { messages: view.context.messages, entryIds: view.context.entryIds ?? [] };
        setMessageKeyAliases((aliases) => carryMessageKeys({ ...loaded, aliases }, next));
        // The read has their entry ids in `entryIds`.
        setLiveUserEntryIds(new Map());
        setMessages(next.messages);
        setEntryIds(next.entryIds);
        setHistoryCursor(view.context.oldestEntryId);
        setHasEarlierMessages(view.context.hasMore);
        setEarlierTurnCount(view.context.turnsBefore ?? 0);
      }
      // Tool-preset state is independent of the view cache: it must be applied
      // on every read, cached window or not (#700).
      sessionToolsPinnedRef.current = d.toolNames !== undefined;
      setToolPresetState(d.toolNames !== undefined ? getPresetFromToolNames(d.toolNames) : CONFIGURED_TOOL_PRESET);
      // Without the live state, the read's own reasoning level shows.
      applySessionRead(includeState ? null : d.context.thinkingLevel);
      setError(null);
      const readSnapshot = revisionUnchanged ? null : snapshotOfSessionRead(sid, view);
      if (readSnapshot) setSessionViewSnapshot(readSnapshot);
      if (d.wrapperRebuilt) {
        closeEvents("rebuilt");
        maintainEventsConnected(sid);
      }

      messagesLoaded = true;
      if (afterRun && readSeq > deferredBashReadSeqRef.current) setPendingBash((pending) => (pending?.result ? null : pending));
      if (showLoading) setLoading(false);
      if (!includeState) return { status: "loaded", agentState: null };

      try {
        const runId = promptRunIdRef.current;
        const usageRequestId = ++contextUsageRequestIdRef.current;
        const stateRes = await fetch(`/api/sessions/${encodeURIComponent(sid)}/state`);
        if (!stateRes.ok) throw new Error(`HTTP ${stateRes.status}`);
        const agentState = await stateRes.json() as LoadedAgentState;
        if (sessionIdRef.current !== sid) return { status: "stale" };
        // Taken before the run's end, it would show that run as still going.
        if (readSeq <= readsBeforeRunEndRef.current) return await rereadAfterRunEnd(sid, false, includeState);

        const liveState = agentState.state;
        syncLiveModel(liveState);
        if (liveState) {
          applyLiveUsage(liveState, sid, runId, usageRequestId);
          if (liveState.systemPrompt !== undefined) setSystemPrompt(liveState.systemPrompt ?? null);
          applyExtensionDisplays(liveState);
          if (liveState.queuedMessages !== undefined) setQueuedMessages(normalizeQueuedMessages(liveState.queuedMessages));

        } else if (!agentState.running) {
          setQueuedMessages({ steering: [], followUp: [] });
        }
        return { status: "loaded", agentState };
      } catch (e) {
        console.error("Failed to load agent state:", e);
        return { status: "loaded", agentState: null };
      }
    } catch (e) {
      // No answer (a page back before the network, a server restarting) says nothing about the
      // session: the chat on screen stays, and is read again once the server can be reached. The
      // error takes the chat's place only if Pi Web did answer, or while nothing is shown yet.
      if (!answered && sessionIdRef.current === sid) readAgain(sid);
      if (answered || (!dataRef.current && messagesRef.current.length === 0)) setError(String(e));
      else console.error("Failed to read the session:", e);
      return { status: "error" };
    } finally {
      if (showLoading && !messagesLoaded) setLoading(false);
    }
    })();
    loadFlightsRef.current.set(flightKey, flight);
    flight.finally(() => {
      if (loadFlightsRef.current.get(flightKey) === flight) loadFlightsRef.current.delete(flightKey);
    });
    return flight;
  }, [applyExtensionDisplays, applyLiveUsage, applySessionRead, closeEvents, maintainEventsConnected, readAgain, setToolPresetState, syncLiveModel, agentRunningRef, contextUsageRequestIdRef, dataRef, deferredBashReadSeqRef, earlierTurnCountRef, entryIdsRef, hasEarlierMessagesRef, historyCursorRef, isReadingHistoryRef, lastReadContextRef, loadFlightsRef, messagesRef, promptRunIdRef, readsBeforeRunEndRef, rereadAfterRunEnd, sessionIdRef, sessionReadSeqRef, sessionToolsPinnedRef, setActiveLeafId, setData, setEarlierTurnCount, setEntryIds, setError, setHasEarlierMessages, setHistoryCursor, setLiveUserEntryIds, setLoading, setMessageKeyAliases, setMessages, setPendingBash, setQueuedMessages, setSystemPrompt, shownRevisionRef]);
  loadSessionRef.current = loadSession;

  const loadContext = useCallback(async (sid: string, leafId: string | null, before?: string | null, options?: { tail?: number; through?: string; signal?: AbortSignal }) => {
    try {
      const params = new URLSearchParams({ deferThinking: "1", deferMedia: "1", deferUploads: "1" });
      if (leafId) params.set("leafId", leafId);
      // Page upward: ask the server for the `tail` ancestors preceding `before`,
      // then prepend them. Omitting `before` fetches the most-recent `tail`.
      if (before) params.set("before", before);
      if (options?.tail) params.set("tail", String(options.tail));
      if (options?.through) params.set("through", options.through);
      const url = `/api/sessions/${encodeURIComponent(sid)}/context?${params}`;
      const res = await fetch(url, { signal: options?.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // No context: `through` is not on this branch.
      const { context: page } = await res.json() as { context: SessionData["context"] | null };
      if (sessionIdRef.current !== sid || options?.signal?.aborted || !sessionHookMountedRef.current || !page) return;
      setHistoryCursor(page.oldestEntryId);
      setHasEarlierMessages(page.hasMore);
      setEarlierTurnCount(page.turnsBefore ?? 0);
      setData((prev) => {
        if (!prev || prev.sessionId !== sid) return prev;
        const context = before ? {
          ...prev.context,
          messages: [...page.messages, ...prev.context.messages],
          entryIds: [...page.entryIds, ...prev.context.entryIds],
          oldestEntryId: page.oldestEntryId,
          hasMore: page.hasMore,
          turnsBefore: page.turnsBefore,
        } : page;
        return { ...prev, context };
      });
      if (before) {
        // Older page: prepend so scroll position stays anchored.
        setMessages((prev) => [...page.messages, ...prev]);
        setEntryIds((prev) => [...page.entryIds, ...prev]);
        // Record the paged-in ids in the cached view so the unmount check
        // (`snapshotCoversLoadedEntries`) keeps the wider window instead of
        // dropping the snapshot.
        const addedEntryIds = page.entryIds ?? [];
        const snapshot = getSessionViewSnapshot(sid);
        if (snapshot && addedEntryIds.length > 0) {
          setSessionViewSnapshot({
            ...snapshot,
            loadedEntryIds: [...addedEntryIds, ...snapshot.loadedEntryIds],
          });
        }
      } else {
        setMessages(page.messages);
        setEntryIds(page.entryIds ?? []);
      }
      return page;
    } catch (e) {
      if (!options?.signal?.aborted) console.error("Failed to load context:", e);
    }
  }, [sessionHookMountedRef, sessionIdRef, setData, setEarlierTurnCount, setEntryIds, setHasEarlierMessages, setHistoryCursor, setMessages]);

  const loadTools = useCallback(async (sid: string) => {
    try {
      const tools = await sendAgentCommand<ToolEntry[]>(sid, { type: "get_tools" });
      if (!tools || !sessionHookMountedRef.current || sessionIdRef.current !== sid) return null;
      setToolPresetState(sessionToolsPinnedRef.current ? getPresetFromTools(tools) : CONFIGURED_TOOL_PRESET);
      onSystemToolsChange?.(tools);
      return tools;
    } catch (e) {
      console.error("Failed to load tools:", e);
      return null;
    }
  }, [onSystemToolsChange, setToolPresetState, sessionHookMountedRef, sessionIdRef, sessionToolsPinnedRef]);

  return { loadTools, loadSession, loadContext };
}

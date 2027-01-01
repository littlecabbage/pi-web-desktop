import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import { useCallback, useMemo } from "react";
import { agentStatusUrl } from "@web/client/agent-client";
import type { SessionStatsInfo } from "@pi-web-desktop/contracts/sessions";
import { mergeSessionStats } from "@pi-web-desktop/session-content/session-stats";
import type { SessionScope, AgentStateResponse, SessionLoad } from "../session-types";
import type { useHistoryState } from "./useHistoryState";
import type { useRunState } from "../lifecycle/useRunState";
import type { useSessionBindings } from "../lifecycle/useSessionBindings";
import type { useModelBindings } from "../lifecycle/useModelBindings";

export function useSessionContext({ scope, records, run, bindings, selection }: {
  scope: SessionScope;
  records: ReturnType<typeof useHistoryState>;
  run: ReturnType<typeof useRunState>;
  bindings: ReturnType<typeof useSessionBindings>;
  selection: ReturnType<typeof useModelBindings>;
}) {
  const { session } = scope;
  const { data, messages } = records;
  const {
    contextUsage, setContextUsage, liveTotalActiveMs, setLiveTotalActiveMs, contextUsageRequestIdRef,
    contextUsageAppliedIdRef, sessionStatsOverride,
  } = run;
  const { sessionIdRef, promptRunIdRef, sessionReadSeqRef, readsBeforeRunEndRef } = bindings;
  const { sessionHookMountedRef, loadSessionRef, modelPicksRef, syncLiveModel, loadFlightsRef } = selection;

  const sessionStats = useMemo(() => {
    // Active time is a monotone sum over the session's entries, so of the two
    // readings the larger one is the newer one: the live state leads while a run
    // appends entries behind the panel's snapshot, and the snapshot leads after
    // a compaction or a reload, which install a newer one without reading the
    // state (#1334).
    const snapshotActiveMs = data?.totalActiveMs;
    const liveActiveMs = liveTotalActiveMs && liveTotalActiveMs.sessionId === data?.sessionId
      ? liveTotalActiveMs.value
      : undefined;
    const totalActiveMs = snapshotActiveMs === undefined && liveActiveMs === undefined
      ? undefined
      : Math.max(snapshotActiveMs ?? 0, liveActiveMs ?? 0);
    if (sessionStatsOverride) {
      return {
        ...sessionStatsOverride,
        totalActiveMs,
        ...(contextUsage ? { contextUsage } : {}),
      };
    }
    const fileStats = data?.stats;
    const stats = mergeSessionStats(fileStats, data?.context.messages ?? [], messages);
    if (stats.tokens.total === 0 && messages.length === 0 && !fileStats) return null;
    return {
      sessionFile: data?.filePath || undefined,
      sessionId: sessionIdRef.current ?? session?.id ?? "",
      sessionName: session?.name,
      ...stats,
      totalActiveMs,
      ...(contextUsage ? { contextUsage } : {}),
    } satisfies SessionStatsInfo;
  }, [messages, sessionStatsOverride, contextUsage, liveTotalActiveMs, data?.sessionId, data?.context.messages, data?.filePath, data?.totalActiveMs, data?.stats, session?.id, session?.name, sessionIdRef]);

  const applyLiveUsage = useCallback((state: AgentStateResponse | undefined, sid: string, runId: number, requestId: number) => {
    if (!sessionHookMountedRef.current || sessionIdRef.current !== sid
      || promptRunIdRef.current !== runId || requestId <= contextUsageAppliedIdRef.current) return false;
    contextUsageAppliedIdRef.current = requestId;
    if (state?.contextUsage !== undefined) setContextUsage(state.contextUsage ?? null);
    if (typeof state?.totalActiveMs === "number") setLiveTotalActiveMs({ sessionId: sid, value: state.totalActiveMs });
    return true;
  }, [contextUsageAppliedIdRef, promptRunIdRef, sessionHookMountedRef, sessionIdRef, setContextUsage, setLiveTotalActiveMs]);

  const refreshContextUsage = useCallback(async (sid: string, options?: { model?: boolean }) => {
    const runId = promptRunIdRef.current;
    const requestId = ++contextUsageRequestIdRef.current;
    const picks = modelPicksRef.current;
    try {
      const res = await fetch(agentStatusUrl(sid));
      if (!res.ok) return;
      const data = await res.json() as { state?: AgentStateResponse };
      // The newest usage read only; a reply without a runtime knows no model and must not blank it.
      if (applyLiveUsage(data.state, sid, runId, requestId) && options?.model && data.state) syncLiveModel(data.state, picks);
    } catch {
      // A later message or the running-state poll retries the usage read.
    }
  }, [applyLiveUsage, modelPicksRef, syncLiveModel, contextUsageRequestIdRef, promptRunIdRef]);

  const rereadAfterRunEnd = useCallback((sid: string, showLoading: boolean, includeState: boolean) => (
    loadSessionRef.current(sid, showLoading, includeState) as Promise<SessionLoad>
  ), [loadSessionRef]);

  // A run's end makes every read already out stale: the end's own read, and any
  // caller after it, must not share one started before (the reconnect's read,
  // #2070). Those still out read again when they return.
  const invalidateSessionReads = useCallback((sid: string) => {
    readsBeforeRunEndRef.current = sessionReadSeqRef.current;
    loadFlightsRef.current.delete(sid);
    loadFlightsRef.current.delete(`force:${sid}`);
  }, [loadFlightsRef, readsBeforeRunEndRef, sessionReadSeqRef]);

  return { applyLiveUsage, rereadAfterRunEnd, refreshContextUsage, invalidateSessionReads, sessionStats };
}

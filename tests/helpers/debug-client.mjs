const SECOND = 1000;
const MINUTE = 60 * SECOND;

export function debugClient({ pageId, now, staleAfterMs, renewIntervalMs }, extra) {
  return {
    pageId,
    sessionId: "s1",
    selectedSessionId: "s1",
    mounted: true,
    wantsStream: true,
    connection: {
      sessionId: "s1",
      state: "connected",
      readyState: 1,
      openedAt: now - 5 * MINUTE,
      connectedAt: now - 5 * MINUTE + 200,
      lastSeenAt: now - 3 * SECOND,
      lastHeartbeatAt: now - 3 * SECOND,
      events: 12,
      opens: 1,
      retries: 0,
      retryDueAt: null,
      watchdogArmed: true,
      staleAfterMs,
      lastError: null,
      lastClose: null,
    },
    released: { active: false, count: 0, lastAt: null },
    reattached: { count: 0, lastAt: null, lastReason: null },
    hiddenReleaseDueAt: null,
    hiddenGraceMs: 60 * SECOND,
    graceDueAt: null,
    run: { agentRunning: false, bashRunning: false, compacting: false, dialogs: 0 },
    lease: {
      renewIntervalMs,
      renewStartedAt: now - 20 * SECOND,
      inFlightSince: null,
      requests: 2,
      unanswered: 0,
      errors: 0,
      last: { at: now - 5 * SECOND, durationMs: 18, outcome: "reply", httpStatus: 200, reply: { running: false, awaitingInput: false, subagentsActive: false } },
    },
    ...extra,
  };
}

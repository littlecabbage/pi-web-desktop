import { randomUUID } from "node:crypto";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { createAgentSessions } from "@pi-web-desktop/core/agent/sessions";
import { activeSession } from "@pi-web-desktop/pi-runtime/sessions/active";
import type { AgentEventStreamSession } from "./agent-event-stream";
import { refusal } from "./errors";
import { allowFileRoot } from "./file-access";
import {
  evictStaleRpcSession,
  getAwaitingInputRpcSessionIds,
  getCompletionNotificationSuppressedRpcSessionIds,
  getLiveRpcSession,
  getRpcSession,
  getRunningRpcSessionIds,
  setRpcSessionTools,
  startRpcSession,
} from "./rpc-manager";
import { wasSessionDeleted } from "./session-delete";
import { invalidateSessionListCache, resolveSessionPath } from "./session-reader";
import { getSessionIdsWithUnsettledSubagentRuns, hasUnsettledSubagentRun } from "./subagent-runtime";

export const agentSessions = createAgentSessions<AgentEventStreamSession, ThinkingLevel>({
  async create(cwd, options) {
    // Only resumes share a lock key. Two new sessions can start in the same millisecond.
    const { session, realSessionId } = await startRpcSession(`__new__${randomUUID()}`, "", cwd, options);
    allowFileRoot(cwd);
    invalidateSessionListCache();
    return { sessionId: realSessionId, session: activeSession(session) };
  },
  live(id, commandType) {
    if (commandType !== undefined) evictStaleRpcSession(id, commandType);
    const session = getLiveRpcSession(id);
    return session && activeSession(session);
  },
  async resume(id, file, toolNames) {
    const { session } = await startRpcSession(id, file, undefined, { toolNames });
    return activeSession(session);
  },
  async setTools(id, toolNames) {
    evictStaleRpcSession(id, "set_tools");
    const existing = getRpcSession(id);
    const file = existing?.sessionFile || await resolveSessionPath(id) || undefined;
    if (!existing?.isAlive() && !file) throw refusal("Session not found", 404);
    const { sessionId, recreated } = await setRpcSessionTools(id, file, toolNames);
    return { sessionId, recreated };
  },
  resolvePath: resolveSessionPath,
  wasDeleted: wasSessionDeleted,
  subagentsActive: hasUnsettledSubagentRun,
});

export function sessionActivity() {
  return {
    runningSessionIds: getRunningRpcSessionIds(),
    awaitingInputSessionIds: getAwaitingInputRpcSessionIds(),
    completionNotificationSuppressedSessionIds: getCompletionNotificationSuppressedRpcSessionIds(),
    subagentsActiveSessionIds: getSessionIdsWithUnsettledSubagentRuns(),
  };
}

import { startAgentSession } from "@pi-web-desktop/pi-runtime/sessions/start";
import { createSessionRegistry } from "@pi-web-desktop/pi-runtime/sessions/registry";
import { SessionManager, type ModelRuntime } from "@earendil-works/pi-coding-agent";
import { randomUUID } from "crypto";
import { existsSync } from "fs";
import {
  cacheSessionPath,
  catalogFirstMessage,
  invalidateSessionListCache,
  invalidateSessionManagerCache,
  invalidateSessionPathCache,
  resolveSessionPath,
} from "@pi-web-desktop/pi-runtime/sessions/session-reader";
import { liveSessionInfos, runtimeMessageText } from "@pi-web-desktop/pi-runtime/sessions/live";
import { sessionNotificationTitle } from "@pi-web-desktop/session-content/session-fork-name";
import { realPathOrResolved } from "@pi-web-desktop/core/security/paths";
import { notifySessionComplete, notifySessionWaiting } from "../notifications/web-push.ts";
import type {
  SessionEntry,
  SessionInfo,
  SubagentSessionStatus,
} from "@pi-web-desktop/session-content/types";
import { applyQueueModes } from "@pi-web-desktop/pi-runtime/sessions/queue";
import {
  readSubagentParentSessionId,
  readSubagentRun,
  readSubagentSessionResources,
  settleOrphanedSubagentStatus,
} from "@pi-web-desktop/pi-runtime/tools/subagents";
import { hasSideMetadata } from "@pi-web-desktop/pi-runtime/sessions/side";
import { createSubagentController, getLiveSubagentStatus } from "./subagent-runtime.ts";
import { isBuiltInSubagentsEnabled } from "@pi-web-desktop/pi-runtime/tools/subagent-settings";
import type { DebugMcpHost, DebugSessionLifecycle, DebugWrapperSnapshot } from "@pi-web-desktop/contracts/debug-types";
import { appendClearedSessionToolSelection, appendSessionToolSelection, validateSessionToolSelection } from "@pi-web-desktop/pi-runtime/tools/session-tool-selection";
import { isThinkingLevel } from "@pi-web-desktop/contracts/thinking-levels";
import {
  AgentSessionWrapper,
  SESSION_IDLE_TIMEOUT_MS,
  SESSION_SHUTDOWN_DEADLINE_MS,
  isReadOnlyCommand,
  type RpcSessionStartOptions,
} from "@pi-web-desktop/pi-runtime/sessions/agent-session-wrapper";
import { readSessionLifecycles, recordSessionStart } from "@pi-web-desktop/pi-runtime/sessions/rpc-session-lifecycle";
import { refusal } from "@pi-web-desktop/contracts/errors";

// The wrapper is in runtime/pi/src/sessions/agent-session-wrapper.ts; its public names stay importable from here.
export { AgentSessionWrapper, MCP_WAIT_STOPPED_MESSAGE, SESSION_IDLE_TIMEOUT_MS, resolveActiveToolNames, resolveSessionIdleTimeoutMs, resolveSessionShutdownDeadlineMs } from "@pi-web-desktop/pi-runtime/sessions/agent-session-wrapper";
export type { AgentEvent, RpcSessionStartOptions } from "@pi-web-desktop/pi-runtime/sessions/agent-session-wrapper";

declare global {
  var __piSessions: Map<string, AgentSessionWrapper> | undefined;
}

const sessionRegistry = createSessionRegistry<AgentSessionWrapper>(globalThis, SESSION_SHUTDOWN_DEADLINE_MS);

function registerRpcWrapper(wrapper: AgentSessionWrapper, startKey?: string): void {
  const sessionId = wrapper.sessionId;
  if (wrapper.sessionFile) {
    cacheSessionPath(sessionId, wrapper.sessionFile);
    // A history read can refill the preview while async startup is in progress.
    invalidateSessionManagerCache(wrapper.sessionFile);
  }
  recordSessionStart(sessionId, sessionRegistry.all());
  sessionRegistry.register(wrapper, startKey);
}

const SUBAGENT_CONTROLLER = createSubagentController({
  getSession: (sessionId) => sessionRegistry.all().get(sessionId),
  registerSession: (inner, options) => {
    const wrapper = new AgentSessionWrapper(inner, {
      ...(options?.exactSystemPrompt !== undefined
        ? { exactSystemPrompt: options.exactSystemPrompt }
        : {}),
      chatOnly: options?.chatOnly,
      suppressCompletionNotifications: true,
      onDirectTurnSettled: (aborted) => SUBAGENT_CONTROLLER.settleDirectTurn(inner.sessionId, aborted),
      ...(options?.mcpHost ? { mcpHost: options.mcpHost } : {}),
    });
    registerRpcWrapper(wrapper);
    return wrapper;
  },
  reopenSession: async (sessionId, sessionFile, options) =>
    (await startRpcSession(sessionId, sessionFile, undefined, {
      ...(options?.parentModelRuntime ? { parentModelRuntime: options.parentModelRuntime } : {}),
    })).session,
  resolveSessionPath,
  invalidateSessionList: invalidateSessionListCache,
  isBuiltInSubagentsEnabled,
});

export function getSubagentRun(sessionId: string) {
  return SUBAGENT_CONTROLLER.get(sessionId);
}

export function steerSubagent(sessionId: string, message: string) {
  return SUBAGENT_CONTROLLER.steer(sessionId, message);
}

export function abortSubagent(sessionId: string) {
  return SUBAGENT_CONTROLLER.abort(sessionId);
}

export function getRpcSession(sessionId: string): AgentSessionWrapper | undefined {
  return sessionRegistry.all().get(sessionId);
}

/**
 * The session's wrapper while it is alive, for reads that should come from its in-memory
 * `SessionManager` rather than the file. A closing wrapper is left out: its replacement may
 * already be reading the file.
 */
export function getLiveRpcSession(sessionId: string): AgentSessionWrapper | undefined {
  const rpc = getRpcSession(sessionId);
  return rpc?.isAlive() ? rpc : undefined;
}

/**
 * The pi CLI and the page can hold the same session file. The page's reads come from the file
 * (GET /api/sessions/[id]), while a live wrapper keeps the leaf this process last appended
 * under: once the CLI pushes the session forward and quits, the wrapper is behind, and a
 * command sent through it would hang off that stale leaf, making the CLI's turns a dead
 * branch (the page then regresses to the point it last wrote, #2075). Drop it before a command
 * that writes, as a ?force=1 read does, so the start that follows opens the file to its end.
 * A read-only command appends nothing and keeps the wrapper it has.
 */
export function evictStaleRpcSession(sessionId: string, commandType: string): boolean {
  if (isReadOnlyCommand(commandType)) return false;
  return getLiveRpcSession(sessionId)?.evictIfDiskAhead() === true;
}

export function applyQueueModesToLiveSessions(): Promise<void> {
  return applyQueueModes(sessionRegistry.all().values());
}

/**
 * The sidebar's rename (#1388). A session a wrapper holds is renamed through
 * `AgentSession.setSessionName()`, as pi's `/name`, so the `session_info` entry hangs off the live
 * leaf and extensions get `session_info_changed`; appended to the file from outside, it was a dead
 * branch the running session never saw. Like the `set_session_name` command it does not wait for
 * session_start: handlers are registered at load, and a session_start that never settles (an
 * unanswered dialog) must not hold the rename. A start in flight is awaited (its `SessionManager`
 * has already read the file), as is a wrapper shutting down (its extensions may still append from
 * its leaf). With no wrapper and no start, `writeToDisk` runs synchronously right after that check,
 * so nothing can open the file between the two. Resolves what `writeToDisk` returns, or true.
 */
export async function renameRpcSession(sessionId: string, name: string, writeToDisk: () => boolean): Promise<boolean> {
  for (;;) {
    const wrapper = sessionRegistry.all().get(sessionId);
    if (wrapper?.isAlive()) {
      wrapper.inner.setSessionName(name);
      invalidateSessionListCache();
      return true;
    }
    const pending = sessionRegistry.pendingStart(sessionId) ?? sessionRegistry.closingWait(sessionId);
    if (!pending) return writeToDisk();
    await pending.catch(() => undefined);
  }
}

export interface SetRpcSessionToolsResult {
  session: AgentSessionWrapper;
  sessionId: string;
  recreated: boolean;
}

/**
 * Persist a normal session's tool selection and rebuild when resource policy changes.
 * An undefined requestedToolNames returns the session to pi's configured defaults:
 * the pin is retracted and the session is rebuilt, because the loadout that
 * settings.json defaultTools resolves to is only known once pi builds the session.
 */
export async function setRpcSessionTools(
  sessionId: string,
  sessionFile: string | undefined,
  requestedToolNames: unknown,
): Promise<SetRpcSessionToolsResult> {
  const toolNames = requestedToolNames === undefined
    ? undefined
    : validateSessionToolSelection(requestedToolNames);
  const existing = getRpcSession(sessionId);

  if (!existing?.isAlive()) {
    if (!sessionFile) throw refusal("Session not found", 404);
    // A wrapper still closing, or a start already under way, owns the file: wait for it and
    // apply the selection to whatever it left, or a start that opened the file first would
    // come up without the selection while this call reported success.
    const pending = sessionRegistry.closingWait(sessionId) ?? sessionRegistry.pendingStart(sessionId);
    if (pending) {
      await pending.catch(() => undefined);
      return setRpcSessionTools(sessionId, sessionFile, requestedToolNames);
    }
    if (!existsSync(sessionFile)) {
      invalidateSessionPathCache(sessionId);
      invalidateSessionListCache();
      throw refusal("Session not found", 404);
    }
    const manager = SessionManager.open(sessionFile, undefined);
    if (readSubagentSessionResources(manager.getEntries())) {
      throw refusal("Subagent tool selection is fixed by its profile", 409);
    }
    if (hasSideMetadata(manager.getEntries())) {
      throw refusal("Side chat tools are fixed when it is forked", 409);
    }
    if (toolNames === undefined) appendClearedSessionToolSelection(manager);
    else appendSessionToolSelection(manager, toolNames);
    invalidateSessionListCache();
    const started = await startRpcSession(sessionId, sessionFile, undefined);
    return { session: started.session, sessionId: started.realSessionId, recreated: false };
  }

  if (existing.isRunning()) throw refusal("Cannot change tools while the session is running", 409);
  if (readSubagentSessionResources(existing.inner.sessionManager.getEntries())) {
    throw refusal("Subagent tool selection is fixed by its profile", 409);
  }
  if (hasSideMetadata(existing.inner.sessionManager.getEntries())) {
    throw refusal("Side chat tools are fixed when it is forked", 409);
  }

  const hasCurrentResourcePolicy = typeof existing.isChatOnly === "function"
    && typeof existing.setActiveToolSelection === "function";
  const crossesChatOnlyBoundary = toolNames === undefined
    || !hasCurrentResourcePolicy
    || existing.isChatOnly() !== (toolNames.length === 0);
  if (toolNames === undefined) appendClearedSessionToolSelection(existing.inner.sessionManager);
  else appendSessionToolSelection(existing.inner.sessionManager, toolNames);
  invalidateSessionListCache();

  if (toolNames !== undefined && !crossesChatOnlyBoundary) {
    existing.setActiveToolSelection(toolNames);
    return { session: existing, sessionId, recreated: false };
  }

  const persistedFile = existing.sessionFile && existsSync(existing.sessionFile)
    ? existing.sessionFile
    : undefined;
  const sessionCwd = existing.cwd;
  // The deferred model it was about to switch to, while a session_start dialog held the switch
  // (#1678): the shutdown below ends that session_start without it. A wrapper from before a hot
  // reload may lack startupModel().
  const { model, thinkingLevel: currentThinkingLevel } = typeof existing.startupModel === "function"
    ? existing.startupModel()
    : { model: existing.inner.model, thinkingLevel: existing.inner.agent.state?.thinkingLevel };
  await existing.shutdown();

  if (persistedFile) {
    const started = await startRpcSession(sessionId, persistedFile, undefined);
    return { session: started.session, sessionId: started.realSessionId, recreated: true };
  }

  const started = await startRpcSession(`__recreate__${randomUUID()}`, "", sessionCwd, {
    ...(toolNames !== undefined ? { toolNames } : {}),
    ...(model ? { initialModel: { provider: model.provider, modelId: model.id } } : {}),
    allowInitialModelFallback: true,
    ...(isThinkingLevel(currentThinkingLevel)
      ? { thinkingLevel: currentThinkingLevel }
      : {}),
  });
  return { session: started.session, sessionId: started.realSessionId, recreated: true };
}

/**
 * A live session's title for its pushes, as its sidebar row has it once the file is listed: `name`,
 * else the first user message with text (scanSessionFileInfo()), a skill expansion as its command.
 */
export function runtimeNotificationTitle(name: string | undefined, manager: Pick<SessionManager, "getEntries">): string | undefined {
  if (name) return sessionNotificationTitle({ name });
  for (const entry of manager.getEntries()) {
    if (entry.type !== "message" || entry.message.role !== "user") continue;
    const text = runtimeMessageText(entry);
    if (text.trim()) return sessionNotificationTitle({ firstMessage: catalogFirstMessage(text) });
  }
  return undefined;
}

/**
 * A subagent's status as the session list and viewer show it. Only this process can finish a
 * run, so a running wrapper or the live run map decides; a persisted `running` / `queued` with
 * neither was left by a process that stopped mid-run and reads as `interrupted`, as
 * `get_subagent_result` reports it. Applied per response, never to the cached scan.
 */
export function subagentDisplayStatus(sessionId: string, persisted: SubagentSessionStatus): SubagentSessionStatus {
  if (sessionRegistry.all().get(sessionId)?.isRunning()) return "running";
  return getLiveSubagentStatus(sessionId) ?? settleOrphanedSubagentStatus(persisted);
}

export function withSubagentDisplayStatus(sessions: SessionInfo[]): SessionInfo[] {
  return sessions.map((session) => {
    const relation = session.relation;
    if (relation?.kind !== "subagent") return session;
    const status = subagentDisplayStatus(session.id, relation.status);
    return status === relation.status ? session : { ...session, relation: { ...relation, status } };
  });
}

export function getRpcSessionInfos(options: { includeTransient?: boolean } = {}): SessionInfo[] {
  return liveSessionInfos(sessionRegistry.all().values(), readSubagentRun, catalogFirstMessage, options);
}

export function hasBusyRpcSessionForCwd(cwd: string): boolean {
  const targetCwd = realPathOrResolved(cwd);
  if (sessionRegistry.isStartingIn(targetCwd)) return true;
  return Array.from(sessionRegistry.all().values()).some(
    (session) => realPathOrResolved(session.cwd) === targetCwd && session.isRunning(),
  );
}

export async function destroyRpcSessionsForCwd(cwd: string): Promise<number> {
  const targetCwd = realPathOrResolved(cwd);
  const sessions = Array.from(sessionRegistry.all().values()).filter(
    (session) => realPathOrResolved(session.cwd) === targetCwd,
  );
  await Promise.all(sessions.map((session) => session.shutdown()));
  return sessions.length;
}

export function getRunningRpcSessionIds(): string[] {
  const ids = new Set<string>();
  for (const [sessionId, session] of sessionRegistry.all()) {
    if (session.isRunning()) ids.add(session.sessionId || sessionId);
  }
  return [...ids];
}

/**
 * The running sessions parked on an extension's dialog, a subset of
 * getRunningRpcSessionIds(): same poll, so the sidebar can tell a run that needs
 * a person from one that is still working.
 */
export function getAwaitingInputRpcSessionIds(): string[] {
  const ids = new Set<string>();
  for (const [sessionId, session] of sessionRegistry.all()) {
    if (session.isAwaitingInput()) ids.add(session.sessionId || sessionId);
  }
  return [...ids];
}

/** One registered wrapper as the debug panel reads it (apps/server/src/services/agent/debug-snapshot.ts). */
export interface RpcSessionDebugEntry {
  snapshot: DebugWrapperSnapshot;
  /** Matches liveness providers registered by file; never sent to the browser. */
  sessionFile: string | null;
  /** The MCP host's state; read for the session the panel shows only. */
  readMcp(): DebugMcpHost | null;
}

type MaybeStaleWrapper = Partial<Pick<AgentSessionWrapper, "isAlive" | "isRunning" | "getDebugSnapshot" | "getMcpDebugSnapshot">>;

/** A wrapper built before a hot reload has no getDebugSnapshot(): only state and running are known. */
function staleWrapperSnapshot(sessionId: string, wrapper: MaybeStaleWrapper): DebugWrapperSnapshot {
  let alive = false;
  let running = false;
  try { alive = typeof wrapper.isAlive === "function" && wrapper.isAlive() === true; } catch { /* unknown: closing */ }
  try { running = typeof wrapper.isRunning === "function" && wrapper.isRunning() === true; } catch { /* unknown: idle */ }
  return {
    sessionId,
    state: alive ? "alive" : "closing",
    stale: true,
    subagent: false,
    chatOnly: false,
    createdAt: null,
    startedAt: null,
    closingAt: null,
    extensions: "none",
    run: {
      running,
      streaming: false,
      promptRunning: false,
      pendingPrompts: 0,
      bashRunning: false,
      compacting: false,
      retrying: false,
      queuedMessages: 0,
      waitingForMcp: false,
      runningTools: 0,
      mutatingCommands: 0,
      replacement: null,
    },
    idle: { timeoutMs: SESSION_IDLE_TIMEOUT_MS, nextCheckAt: null, lastResetAt: null, forcedByStop: false },
    awaitingInput: false,
    pendingUiRequests: 0,
    customUis: 0,
    eventListeners: 0,
    lastEvent: null,
    lastCommand: null,
  };
}

/**
 * Every registered wrapper, closing ones included, for the debug panel. Reads the registry
 * without installing process handlers and only reads each wrapper: one
 * that fails to describe itself is listed as stale rather than failing the rest.
 */
export function getRpcSessionDebugSnapshots(): RpcSessionDebugEntry[] {
  const registry = sessionRegistry.peek();
  if (!(registry instanceof Map)) return [];
  const entries: RpcSessionDebugEntry[] = [];
  for (const [key, session] of registry) {
    const wrapper = session as MaybeStaleWrapper & { readonly sessionFile?: unknown };
    let snapshot: DebugWrapperSnapshot;
    try {
      snapshot = typeof wrapper.getDebugSnapshot === "function"
        ? wrapper.getDebugSnapshot()
        : staleWrapperSnapshot(key, wrapper);
    } catch {
      snapshot = staleWrapperSnapshot(key, wrapper);
    }
    if (!snapshot.sessionId) snapshot = { ...snapshot, sessionId: key };
    let sessionFile: string | null = null;
    try {
      sessionFile = typeof wrapper.sessionFile === "string" && wrapper.sessionFile ? wrapper.sessionFile : null;
    } catch { /* matched by id only */ }
    entries.push({
      snapshot,
      sessionFile,
      readMcp: () => typeof wrapper.getMcpDebugSnapshot === "function" ? wrapper.getMcpDebugSnapshot() : null,
    });
  }
  return entries;
}

/** The start and close history of a session id; null when no wrapper was started for it. */
export function getRpcSessionLifecycle(sessionId: string): DebugSessionLifecycle | null {
  const lifecycle = readSessionLifecycles()?.get(sessionId);
  if (!lifecycle || typeof lifecycle.starts !== "number") return null;
  return {
    starts: lifecycle.starts,
    firstStartedAt: lifecycle.firstStartedAt,
    lastStartedAt: lifecycle.lastStartedAt,
    lastClosedAt: lifecycle.lastClosedAt ?? null,
  };
}

/**
 * The startRpcSession() calls under way with no alive wrapper yet: a lock outlives the
 * wrapper's registration while a deferred model is switched to. `__new__…` and
 * `__recreate__…` keys name a start whose id pi has not chosen yet; once its wrapper is
 * registered, the key is looked up under that id.
 */
export function getRpcStartingSessionIds(): string[] {
  return sessionRegistry.startingIds();
}

export function getCompletionNotificationSuppressedRpcSessionIds(): string[] {
  const ids = new Set<string>();
  for (const [sessionId, session] of sessionRegistry.all()) {
    if (session.isRunning() && session.hasSuppressedCompletionNotifications()) {
      ids.add(session.sessionId || sessionId);
    }
  }
  return [...ids];
}

/** The model runtime of a subagent child's parent, while the parent's session is open here. */
function openParentModelRuntime(entries: readonly SessionEntry[]): ModelRuntime | undefined {
  const parentId = readSubagentParentSessionId(entries);
  const parent = parentId ? sessionRegistry.all().get(parentId) : undefined;
  return parent?.isAlive() ? parent.inner.modelRuntime as ModelRuntime : undefined;
}

/**
 * Get or create an AgentSession for the given session.
 * For new sessions (sessionFile === ""), pi generates its own id.
 * New sessions resolve enabledModels before construction so the initial model,
 * thinking pin, and SDK scopedModels share one settings snapshot.
 * Pass options.toolNames to pre-configure active tools (empty = all disabled).
 */

export async function startRpcSession(
  sessionId: string,
  sessionFile: string,
  cwd: string | undefined,
  options: RpcSessionStartOptions = {},
): Promise<{ session: AgentSessionWrapper; realSessionId: string }> {
  const requestedToolNames = options.toolNames === undefined
    ? undefined
    : validateSessionToolSelection(options.toolNames);
  return sessionRegistry.start(sessionId, (trackCwd) =>
    startAgentSession({ sessionId, sessionFile, cwd, options, requestedToolNames }, trackCwd, {
      subagents: SUBAGENT_CONTROLLER,
      openParentModelRuntime,
      register: registerRpcWrapper,
      invalidateMissingSession(id) {
        invalidateSessionPathCache(id);
        invalidateSessionListCache();
      },
      invalidatePreview: invalidateSessionManagerCache,
      startNewSession: async (id, file, nextOptions) =>
        (await startRpcSession(id, file, undefined, nextOptions)).session,
      listeners: manager => ({
        onAgentRunComplete(id, name, failed) {
          void notifySessionComplete(id, runtimeNotificationTitle(name, manager), failed).catch((error) => {
            console.error("[pi-web] failed to send completion push:", error instanceof Error ? error.message : error);
          });
        },
        onAwaitingInput(id, name, requestId, message) {
          void notifySessionWaiting(id, runtimeNotificationTitle(name, manager), requestId, message).catch((error) => {
            console.error("[pi-web] failed to send waiting push:", error instanceof Error ? error.message : error);
          });
        },
      }),
    }),
  );
}

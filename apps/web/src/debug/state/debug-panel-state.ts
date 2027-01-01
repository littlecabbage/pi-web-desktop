import type {
  DebugEventConnectionSnapshot,
  DebugEventStreamState,
  DebugMcpServer,
  DebugSessionSummary,
  DebugStreamCloseReason,
  DebugTrackedEventSource,
  DebugTrackedEventSourceKind,
  DebugWrapperSnapshot,
} from "@pi-web-desktop/contracts/debug-types";
import { projectNameOf } from "@pi-web-desktop/contracts/workspace";
import type { SubagentSessionStatus } from "@pi-web-desktop/session-content/types";
import type { MessageKey, Translate } from "@pi-web-desktop/i18n/types";
import { shortDebugId } from "./time";
import type { DebugPollFailure } from "./poller";

/**
 * The debug panel's pure parts (apps/web/src/debug/DebugPanel.tsx): what it reads of the page each second,
 * its poll of `GET /api/agent/debug`, the shape check of the answer, durations and countdowns, the
 * issues it lists, its poll samples and the server's sessions grouped like the sidebar. Every
 * reference to the page's tracked stream objects stays here, so the component never names them.
 * Nothing here opens, renews or reconnects anything.
 */

/** The page's own state is read this often while the panel is open. */
export const DEBUG_TICK_MS = 1000;
/** The server is asked this often while the panel is open and the page visible. */
export const DEBUG_POLL_MS = 2000;

// ── Keys chosen at run time (literal maps, so the translation tests find them) ──

export const DEBUG_STREAM_STATE_KEYS: Record<DebugEventStreamState, MessageKey> = {
  idle: "debug.stream.state.idle",
  connecting: "debug.stream.state.connecting",
  connected: "debug.stream.state.connected",
  retrying: "debug.stream.state.retrying",
};

export const DEBUG_STREAM_ERROR_KEYS: Record<"ready_timeout" | "startup_error" | "error" | "stale", MessageKey> = {
  ready_timeout: "debug.stream.error.readyTimeout",
  startup_error: "debug.stream.error.startup",
  error: "debug.stream.error.error",
  stale: "debug.stream.error.stale",
};

export const DEBUG_REATTACH_REASON_KEYS: Record<"visible" | "activity", MessageKey> = {
  visible: "debug.stream.reattach.visible",
  activity: "debug.stream.reattach.activity",
};

export const DEBUG_SOURCE_KIND_KEYS: Record<DebugTrackedEventSourceKind, MessageKey> = {
  agent: "debug.page.source.agent",
  "file-watch": "debug.page.source.fileWatch",
  terminal: "debug.page.source.terminal",
};

export const DEBUG_SOURCE_STATE_KEYS: Record<DebugTrackedEventSource["state"], MessageKey> = {
  connecting: "debug.page.source.connecting",
  open: "debug.page.source.open",
};

export const DEBUG_LEASE_OUTCOME_KEYS: Record<"reply" | "unanswered" | "error", MessageKey> = {
  reply: "debug.lease.outcome.reply",
  unanswered: "debug.lease.outcome.unanswered",
  error: "debug.lease.outcome.error",
};

export const DEBUG_SESSION_STATE_KEYS: Record<DebugSessionSummary["state"], MessageKey> = {
  alive: "debug.state.alive",
  closing: "debug.state.closing",
  none: "debug.state.none",
};

export const DEBUG_EXTENSIONS_KEYS: Record<DebugWrapperSnapshot["extensions"], MessageKey> = {
  binding: "debug.server.extensions.binding",
  bound: "debug.server.extensions.bound",
  failed: "debug.server.extensions.failed",
  none: "debug.server.extensions.none",
};

export const DEBUG_POLL_FAILURE_KEYS: Record<DebugPollFailure["kind"], MessageKey> = {
  timeout: "debug.poll.timeout",
  http: "debug.poll.http",
  network: "debug.poll.network",
  invalid: "debug.poll.invalid",
};

/** A subagent run's status: the agent switcher's words, and "unknown" for one the server could not read. */
export const DEBUG_RUN_STATUS_KEYS: Record<SubagentSessionStatus | "unknown", MessageKey> = {
  starting: "agentSwitcher.status.starting",
  queued: "agentSwitcher.status.queued",
  running: "agentSwitcher.status.running",
  completed: "agentSwitcher.status.completed",
  failed: "agentSwitcher.status.failed",
  aborted: "agentSwitcher.status.aborted",
  interrupted: "agentSwitcher.status.interrupted",
  unknown: "debug.unknown",
};

export const DEBUG_CLOSE_REASON_KEYS: Record<DebugStreamCloseReason, MessageKey> = {
  released: "debug.stream.close.released",
  grace_end: "debug.stream.close.graceEnd",
  send_failed: "debug.stream.close.sendFailed",
  set_tools: "debug.stream.close.setTools",
  rebuilt: "debug.stream.close.rebuilt",
  deselected: "debug.stream.close.deselected",
  stuck: "debug.stream.close.stuck",
  replaced: "debug.stream.close.replaced",
};

/**
 * A code the panel shows (a server's string, a close reason): its word from one of the maps above,
 * else the code as it came, so a value newer than the map still reads as itself.
 */
export function translateDebugCode(code: string, keys: Readonly<Record<string, MessageKey>>, t: Translate): string {
  return Object.prototype.hasOwnProperty.call(keys, code) ? t(keys[code]) : code;
}

// ── Tones and labels ──

/** How a mark is drawn: the theme's text, dim and accent colors, or the panel's three state colors. */
export type DebugTone = "ok" | "accent" | "muted" | "dim" | "warning" | "error";

/** A session's name for the panel, from the session list; null when the list does not have it. */
export type DebugTitleOf = (sessionId: string) => string | null;

/** The panel's parts of one line, the empty ones left out. */
export const joinParts = (parts: readonly (string | null | false | undefined)[]) => parts.filter(Boolean).join(" · ");

/** A stream's tone by the page holding it: this page accent, another page muted, none dim. */
export function debugHolderTone(holder: string | null, myHolder: string | null): DebugTone {
  if (holder === null) return "dim";
  return holder === myHolder ? "accent" : "muted";
}

/** "this page 3fa2c1d9", "other page 9e8d7c6b", or "no page id" for a stream opened without one. */
export function debugHolderLabel(holder: string | null, myHolder: string | null, t: Translate): string {
  if (holder === null) return t("debug.holder.none");
  return `${t(holder === myHolder ? "debug.holder.thisPage" : "debug.holder.otherPage")} ${shortDebugId(holder)}`;
}

/** This page's entries first, the rest in the order given. */
export function thisPageFirst<T extends { holder: string | null }>(items: readonly T[], myHolder: string | null): T[] {
  const mine = items.filter((item) => item.holder !== null && item.holder === myHolder);
  return [...mine, ...items.filter((item) => !mine.includes(item))];
}

/** "SSE: 2 (this page 1, other page 1)": a badge run's name, counting this page's apart. */
export function holderGroupLabel(name: string, holders: readonly (string | null)[], myHolder: string | null, t: Translate): string {
  const mine = holders.filter((holder) => holder !== null && holder === myHolder).length;
  return `${name}: ${holders.length} (${t("debug.holder.thisPage")} ${mine}, ${t("debug.holder.otherPage")} ${holders.length - mine})`;
}

/** What a session's status slot shows: awaiting input wins over running, as in the sidebar. */
export type DebugStatusState = "running" | "awaiting" | "alive" | "closing" | "none" | "starting";

export const DEBUG_STATUS_KEYS: Record<DebugStatusState, MessageKey> = {
  running: "debug.overlay.running",
  awaiting: "debug.overlay.awaiting",
  alive: "debug.state.alive",
  closing: "debug.state.closing",
  none: "debug.state.none",
  starting: "debug.server.starting",
};

export function debugStatusState(session: { awaitingInput: boolean; running: boolean; state: "alive" | "closing" | "none" }): DebugStatusState {
  if (session.awaitingInput) return "awaiting";
  if (session.running) return "running";
  return session.state;
}

/** A page source's name: a chat stream's session title (else its short id), a watched file's or a terminal's folder name. */
export function sourceDisplayLabel(source: { kind: DebugTrackedEventSourceKind; label: string | null }, titleOf?: DebugTitleOf): string {
  if (source.label === null) return "—";
  if (source.kind === "agent") return titleOf?.(source.label) ?? shortDebugId(source.label);
  return projectNameOf(source.label);
}

// ── Scales ──

/** A value's share of the scale it is drawn against, 0..1; null when there is no scale. */
export function barFraction(value: number, scale: number): number | null {
  if (!(scale > 0)) return null;
  const fraction = value / scale;
  if (!Number.isFinite(fraction)) return 0;
  return Math.min(1, Math.max(0, fraction));
}

/** The time since the chat's stream last sent anything, while its watchdog judges it; else null. */
export function streamFreshness(connection: DebugEventConnectionSnapshot | null, now: number): { ageMs: number; staleAfterMs: number } | null {
  if (!connection || connection.state !== "connected" || !connection.watchdogArmed) return null;
  const staleAfterMs = connection.staleAfterMs;
  if (staleAfterMs === null || !(staleAfterMs > 0) || connection.lastSeenAt === null) return null;
  return { ageMs: Math.max(0, now - connection.lastSeenAt), staleAfterMs };
}

/** Silence on the chat's stream: amber from half the watchdog's limit, red once it is reached. */
export function freshnessTone(ageMs: number, staleAfterMs: number): "dim" | "warning" | "error" {
  if (!(staleAfterMs > 0)) return "dim";
  if (ageMs >= staleAfterMs) return "error";
  return ageMs >= staleAfterMs / 2 ? "warning" : "dim";
}

/** An MCP server's dot: filled for a settled state, a ring while it connects or after it was let go. */
export function mcpServerTone(server: DebugMcpServer): { tone: DebugTone; filled: boolean } {
  if (server.hasError || server.state === "failed" || server.state === "conflict") return { tone: "error", filled: true };
  if (server.released) return { tone: "dim", filled: false };
  if (server.state === "connected") return { tone: "ok", filled: true };
  if (server.state === "connecting") return { tone: "warning", filled: false };
  if (server.state === "needs-auth" || server.state === "not-trusted" || server.state === "disconnected") return { tone: "warning", filled: true };
  return { tone: "muted", filled: false };
}

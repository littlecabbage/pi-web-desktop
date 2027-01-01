import type { DebugTrackedEventSource, DebugTrackedEventSourceKind } from "@pi-web-desktop/contracts/debug-types";
import type { Translate } from "@pi-web-desktop/i18n/types";
import {
  DEBUG_SOURCE_KIND_KEYS,
  DEBUG_SOURCE_STATE_KEYS,
  type DebugTitleOf,
  joinParts,
  sourceDisplayLabel,
} from "./debug-panel-state";
import { formatAgo } from "./time";

// ── This page's sources ──

/** HTTP/1.1's connections per origin, for all of a browser's tabs (#1283). */
export const HTTP1_CONNECTIONS = 6;

/** One of this page's sources as the meter draws it. */
export interface DebugPoolSlot {
  id: number;
  kind: DebugTrackedEventSourceKind;
  label: string | null;
  /** The chat's own stream (an agent source for the session the chat works on). */
  chat: boolean;
  connecting: boolean;
  opens: number;
  errors: number;
  createdAt: number;
}

export interface DebugPool {
  protocol: string | null;
  /** Six slots on HTTP/1.1; no slots (null) on h2/h3 or an unknown protocol. */
  cap: typeof HTTP1_CONNECTIONS | null;
  /** The sources drawn, oldest first: at most the cap. */
  slots: DebugPoolSlot[];
  /** Every source this page holds. */
  mine: number;
  /** Sources past the cap. */
  overflow: number;
  /** Every source this page holds, by kind: the meter's name says what its slots count. */
  kinds: Record<DebugTrackedEventSourceKind, number>;
  /** The count's tone: amber at five of six open, red at six or more (a source still connecting holds none). */
  tone: "dim" | "warning" | "error";
}

/** This page's sources against HTTP/1.1's six connections; other pages' streams are never counted here. */
export function poolSlots(sources: readonly DebugTrackedEventSource[], protocol: string | null, chatSessionId: string | null): DebugPool {
  const ordered = [...sources].sort((a, b) => a.createdAt - b.createdAt);
  const all = ordered.map((source): DebugPoolSlot => ({
    id: source.id,
    kind: source.kind,
    label: source.label,
    chat: source.kind === "agent" && chatSessionId !== null && source.label === chatSessionId,
    connecting: source.state === "connecting",
    opens: source.opens,
    errors: source.errors,
    createdAt: source.createdAt,
  }));
  const cap = protocol === "http/1.1" ? HTTP1_CONNECTIONS : null;
  const mine = all.length;
  // Between an EventSource's retries nothing is connected: only open sources take a connection.
  const held = all.filter((slot) => !slot.connecting).length;
  // All of them, those past the cap too.
  const kinds: Record<DebugTrackedEventSourceKind, number> = { agent: 0, "file-watch": 0, terminal: 0 };
  for (const slot of all) kinds[slot.kind] = (kinds[slot.kind] ?? 0) + 1;
  return {
    protocol,
    cap,
    slots: cap === null ? all : all.slice(0, cap),
    mine,
    overflow: cap === null ? 0 : Math.max(0, mine - cap),
    kinds,
    tone: cap === null ? "dim" : held >= cap ? "error" : held >= cap - 1 ? "warning" : "dim",
  };
}

/** "Agent 1", "File watch 2": the kinds this page holds, for the meter's name. */
export function debugPoolKindCounts(pool: DebugPool, t: Translate): string[] {
  return (Object.keys(DEBUG_SOURCE_KIND_KEYS) as DebugTrackedEventSourceKind[])
    .filter((kind) => pool.kinds[kind] > 0)
    .map((kind) => `${t(DEBUG_SOURCE_KIND_KEYS[kind])} ${pool.kinds[kind]}`);
}

/** "File watch · app.tsx · open · opened 1× · 0 errors · 4m 12s ago". */
export function debugSlotTitle(slot: DebugPoolSlot, now: number, t: Translate, titleOf?: DebugTitleOf): string {
  return joinParts([
    t(DEBUG_SOURCE_KIND_KEYS[slot.kind]),
    sourceDisplayLabel(slot, titleOf),
    t(DEBUG_SOURCE_STATE_KEYS[slot.connecting ? "connecting" : "open"]),
    t("debug.page.sourceCounts", { opens: slot.opens, errors: slot.errors }),
    formatAgo(now - slot.createdAt, t),
  ]);
}

/** This page's agent streams for a session: the share of the server's count that is ours. */
export function pageAgentStreamCount(sources: readonly DebugTrackedEventSource[], sessionId: string): number {
  return sources.filter((source) => source.kind === "agent" && source.label === sessionId).length;
}

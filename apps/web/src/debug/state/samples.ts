import type { DebugRunningPoll } from "@pi-web-desktop/contracts/debug-types";
import { DEBUG_POLL_MS } from "./debug-panel-state";
import { DEBUG_POLL_TIMEOUT_MS, type DebugServerReading } from "./poller";
import { clampMs } from "./time";

// ── Poll samples ──

/** Round trips kept per sparkline. */
export const DEBUG_SAMPLE_COUNT = 30;

export interface DebugSample {
  ms: number;
  tone: "dim" | "warning" | "error";
  /** No answer: drawn at full height. */
  failed: boolean;
}

export interface DebugSamples {
  poll: DebugSample[];
  running: DebugSample[];
}

export const EMPTY_DEBUG_SAMPLES: DebugSamples = { poll: [], running: [] };

function answeredSample(ms: number): DebugSample {
  const value = clampMs(ms);
  return { ms: value, tone: value >= DEBUG_POLL_MS ? "warning" : "dim", failed: false };
}

/** The panel's own poll: its round trip, or a failure (a timeout amber, anything else red). */
export function debugPollSample(reading: DebugServerReading): DebugSample | null {
  if (reading.failure) {
    const timeout = reading.failure.kind === "timeout";
    return { ms: timeout ? DEBUG_POLL_TIMEOUT_MS : 0, tone: timeout ? "warning" : "error", failed: true };
  }
  return reading.roundTripMs === null ? null : answeredSample(reading.roundTripMs);
}

/** The sidebar's running poll; an aborted one (the page hid, a newer poll replaced it) is no sample. */
export function runningPollSample(last: DebugRunningPoll["last"]): DebugSample | null {
  if (!last || last.outcome === "aborted") return null;
  if (last.outcome === "error") return { ms: clampMs(last.durationMs), tone: "error", failed: true };
  return answeredSample(last.durationMs);
}

export function pushDebugSample(list: readonly DebugSample[], sample: DebugSample, max = DEBUG_SAMPLE_COUNT): DebugSample[] {
  const next = [...list, sample];
  return next.length > max ? next.slice(next.length - max) : next;
}

/** A bar's height, 0..1: the poll's 5 s timeout is full height, on a square-root scale (20 ms a stub, 2 s most of it). */
export function sparkHeight(ms: number): number {
  return Math.min(1, Math.max(0.08, Math.sqrt(clampMs(ms) / DEBUG_POLL_TIMEOUT_MS)));
}

/** Answered samples only: how many, their median and their longest. */
export function sparkStats(samples: readonly DebugSample[]): { count: number; median: number; max: number } {
  const answered = samples.filter((sample) => !sample.failed).map((sample) => sample.ms).sort((a, b) => a - b);
  if (answered.length === 0) return { count: 0, median: 0, max: 0 };
  const middle = Math.floor(answered.length / 2);
  const median = answered.length % 2 === 1 ? answered[middle] : (answered[middle - 1] + answered[middle]) / 2;
  return { count: answered.length, median, max: answered[answered.length - 1] };
}

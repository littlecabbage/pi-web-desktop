import { randomUUID } from "crypto";
import { execFile } from "child_process";
import { readFile } from "fs/promises";
import { samePath } from "../security/paths.ts";
import { isServiceClosing, serviceLifecycle } from "../events/service-lifecycle.ts";

export type TerminalEvent =
  | { type: "output"; data: string; offset: number; reset?: boolean }
  | { type: "exit"; exitCode: number }
  | { type: "closed" };

type TerminalListener = (event: TerminalEvent) => void;

// The host owns the native module and platform-specific shell selection.
interface TerminalProcess {
  readonly pid: number;
  onData(callback: (data: string) => void): void;
  onExit(callback: (event: { exitCode: number }) => void): void;
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(signal?: string): void;
}

interface TerminalRecord {
  pty: TerminalProcess;
  cwd: string;
  listeners: Set<TerminalListener>;
  /** The newest output, up to twice MAX_BACKLOG; a new stream replays the last MAX_BACKLOG of it. */
  backlog: string;
  offset: number;
  exited: boolean;
  exitCode: number | null;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
  /**
   * For the debug panel: when `cleanupTimer` removes the shell; null while no cleanup is armed
   * (a stream is attached). A record created before a hot reload has none.
   */
  cleanupAt?: number | null;
}

declare global {
  var __piWebTerminals: Map<string, TerminalRecord> | undefined;
}

// ponytail: bounded replay; use terminal serialization if full-screen snapshots become necessary.
const MAX_BACKLOG = 128 * 1024;
export const TERMINAL_RECONNECT_MS = 120_000;

/**
 * Whether the shell is running a program in the foreground: a pty's foreground process group
 * (tpgid) is the shell's own at a prompt, and the command's while one runs. The shell's children
 * are no measure of that: a prompt theme may keep a helper running beside an idle prompt
 * (powerlevel10k's gitstatusd, zsh-async workers), and such a shell would never be closed. So a
 * background or stopped job does not count either. Linux has tpgid in /proc; macOS has `ps`.
 * Windows has neither, and there the answer is always no, so a terminal closes as before.
 */
async function runsForegroundProgram(shellPid: number): Promise<boolean> {
  if (process.platform === "win32") return false;
  // A pty's shell leads its session, so its process group has its pid.
  const foreign = (tpgid: number) => tpgid > 0 && tpgid !== shellPid;
  try {
    // "pid (comm) state ppid pgrp session tty_nr tpgid …", and comm may hold spaces and brackets.
    const stat = await readFile(`/proc/${shellPid}/stat`, "utf8");
    return foreign(Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[5]));
  } catch {
    // Not Linux.
  }
  return new Promise((resolve) => {
    execFile("ps", ["-o", "tpgid=", "-p", String(shellPid)], { timeout: 5000 }, (error, stdout) => resolve(!error && foreign(Number(stdout.trim()))));
  });
}

/** Replaceable in tests. */
export const terminalChecks = { runsForegroundProgram };

function registry(): Map<string, TerminalRecord> {
  if (!globalThis.__piWebTerminals) {
    globalThis.__piWebTerminals = new Map();
    const shutdown = () => {
      for (const id of globalThis.__piWebTerminals!.keys()) killTerminal(id, true);
    };
    serviceLifecycle(process).onShutdown(shutdown, shutdown);
  }
  return globalThis.__piWebTerminals;
}

function emit(record: TerminalRecord, event: TerminalEvent): void {
  for (const listener of record.listeners) listener(event);
}

function scheduleCleanup(id: string, record: TerminalRecord): void {
  if (record.cleanupTimer || record.listeners.size || registry().get(id) !== record) return;
  record.cleanupAt = Date.now() + TERMINAL_RECONNECT_MS;
  record.cleanupTimer = setTimeout(() => void expire(id, record), TERMINAL_RECONNECT_MS);
  record.cleanupTimer.unref?.();
}

/**
 * No stream for TERMINAL_RECONNECT_MS. A shell at its prompt is closed; one still running a
 * program in the foreground (a dev server, a build) is kept, and looked at again after the same time.
 */
async function expire(id: string, record: TerminalRecord): Promise<void> {
  record.cleanupTimer = null;
  record.cleanupAt = null;
  const busy = !record.exited && await terminalChecks.runsForegroundProgram(record.pty.pid);
  // A stream may have come back, or the terminal been closed, while the check ran.
  if (record.listeners.size || record.cleanupTimer || registry().get(id) !== record) return;
  if (busy) scheduleCleanup(id, record);
  else killTerminal(id);
}

function dimension(value: number, fallback: number): number {
  return Math.min(1000, Math.max(2, Number.isFinite(value) ? Math.floor(value) : fallback));
}

export function openTerminal(
  spawnPty: (cwd: string, cols: number, rows: number) => TerminalProcess,
  cwd: string,
  cols: number,
  rows: number,
  id: string = randomUUID(),
): string {
  if (isServiceClosing(process)) throw new Error("pi-web server shutting down");
  const existing = registry().get(id);
  if (existing) {
    if (!samePath(existing.cwd, cwd)) throw new Error("Terminal belongs to a different workspace");
    return id;
  }
  const pty = spawnPty(cwd, dimension(cols, 80), dimension(rows, 24));
  const record: TerminalRecord = {
    pty,
    cwd,
    listeners: new Set(),
    backlog: "",
    offset: 0,
    exited: false,
    exitCode: null,
    cleanupTimer: null,
    cleanupAt: null,
  };
  registry().set(id, record);
  // Includes creations whose response or initial SSE connection never arrives.
  scheduleCleanup(id, record);

  pty.onData((data) => {
    record.backlog += data;
    // Cut back once it has doubled, not on every chunk: each cut copies the whole replay.
    if (record.backlog.length > 2 * MAX_BACKLOG) record.backlog = record.backlog.slice(-MAX_BACKLOG);
    record.offset += data.length;
    emit(record, { type: "output", data, offset: record.offset });
  });
  pty.onExit(({ exitCode }) => {
    if (record.cleanupTimer) clearTimeout(record.cleanupTimer);
    record.cleanupTimer = null;
    record.cleanupAt = null;
    record.exited = true;
    record.exitCode = exitCode;
    emit(record, { type: "exit", exitCode });
    scheduleCleanup(id, record);
  });
  return id;
}

export function hasTerminal(id: string): boolean {
  return registry().has(id);
}

export function getTerminalCwd(id: string): string | undefined {
  return registry().get(id)?.cwd;
}

/**
 * Counts for the debug panel. Reads the map as it is: `registry()` would create it and install
 * the process handlers, and nothing here touches a timer or a stream. A record from before a hot
 * reload has no `cleanupAt` and adds no deadline.
 */
export function getTerminalStats(now = Date.now()) {
  const stats = { count: 0, listeners: 0, detached: 0, exited: 0, nextCleanupAt: null as number | null };
  const terminals = globalThis.__piWebTerminals;
  if (!(terminals instanceof Map)) return stats;
  for (const record of terminals.values()) {
    const listeners = record.listeners?.size ?? 0;
    stats.count += 1;
    stats.listeners += listeners;
    if (listeners === 0) stats.detached += 1;
    if (record.exited) stats.exited += 1;
    const cleanupAt = record.cleanupAt;
    if (typeof cleanupAt !== "number") continue;
    // A deadline already passed fires on the next turn of the loop.
    const due = Math.max(cleanupAt, now);
    if (stats.nextCleanupAt === null || due < stats.nextCleanupAt) stats.nextCleanupAt = due;
  }
  return stats;
}

export function subscribeTerminal(
  id: string,
  listener: TerminalListener,
  after?: number,
): { output: Extract<TerminalEvent, { type: "output" }>; exited: boolean; exitCode: number | null; unsubscribe: () => void } | null {
  const record = registry().get(id);
  if (!record) return null;
  record.listeners.add(listener);
  if (record.cleanupTimer) clearTimeout(record.cleanupTimer);
  record.cleanupTimer = null;
  record.cleanupAt = null;
  const backlog = record.backlog.slice(-MAX_BACKLOG);
  const start = record.offset - backlog.length;
  const reset = after === undefined || after < start || after > record.offset;
  return {
    output: {
      type: "output",
      data: reset ? backlog : backlog.slice(after - start),
      offset: record.offset,
      reset,
    },
    exited: record.exited,
    exitCode: record.exitCode,
    unsubscribe: () => {
      record.listeners.delete(listener);
      scheduleCleanup(id, record);
    },
  };
}

export function writeTerminal(id: string, data: string): boolean {
  const record = registry().get(id);
  if (!record || record.exited) return false;
  record.pty.write(data);
  return true;
}

export function resizeTerminal(id: string, cols: number, rows: number): boolean {
  const record = registry().get(id);
  if (!record || record.exited) return false;
  record.pty.resize(dimension(cols, 80), dimension(rows, 24));
  return true;
}

export function killTerminal(id: string, force = false): boolean {
  const record = registry().get(id);
  if (!record) return false;
  if (record.cleanupTimer) clearTimeout(record.cleanupTimer);
  record.cleanupAt = null;
  registry().delete(id);
  if (!record.exited) {
    // node-pty on Windows throws for any signal, possibly later in a deferred
    // callback, and its plain kill() already ends the console's processes.
    if (process.platform === "win32") {
      record.pty.kill();
    } else {
      record.pty.kill(force ? "SIGKILL" : undefined);
    }
    // A shell may trap SIGHUP; explicit close and lease expiry must still finish.
    if (!force && process.platform !== "win32") {
      record.cleanupTimer = setTimeout(() => {
        if (!record.exited) record.pty.kill("SIGKILL");
      }, 2000);
      record.cleanupTimer.unref?.();
    }
  }
  emit(record, { type: "closed" });
  record.listeners.clear();
  return true;
}

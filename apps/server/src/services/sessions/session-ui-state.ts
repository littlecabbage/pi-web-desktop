import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import lockfile from "proper-lockfile";
import { createSessionUiStateStore, type SessionUiStateCache } from "@pi-web-desktop/core/storage/session-ui-state";
import { STATE_FILENAME } from "@pi-web-desktop/core/storage/seed-session-state";
import { previousName } from "../../../../../bin/legacy-identifiers.mjs";
import { errorCode } from "@pi-web-desktop/contracts/errors";
import { serializeByKey } from "@pi-web-desktop/core/config/key-serializer";
import { readRegularFileText } from "@pi-web-desktop/core/config/regular-file";

// Route handlers are bundled separately and hot reload re-evaluates modules; globalThis keeps one queue per process.
const QUEUE_KEY: symbol = Symbol.for("pi-web:session-ui-state-write-queue");

/**
 * About three seconds of retries in all, as for `mcp.json`: writes are
 * serialized before the lock, so only another process holds it, and only for
 * one short write. A compromised lock is logged: proper-lockfile's default
 * throws from a timer, which would take the whole server down.
 */
const LOCK_OPTIONS = {
  realpath: false,
  stale: 10_000,
  retries: { retries: 10, factor: 2, minTimeout: 25, maxTimeout: 500 },
  onCompromised: (error: Error) => {
    console.warn(`[pi-web] the session UI state lock was compromised: ${error.message}`);
  },
};

/** Another process held the file's lock for longer than the retries wait. */
export class SessionUiStateLockedError extends Error {
  constructor(message = "Another process holds the session UI state lock") {
    super(message);
    this.name = "SessionUiStateLockedError";
  }
}

function withLock<T>(path: string, edit: () => T): Promise<T> {
  return serializeByKey(QUEUE_KEY, path, async () => {
    mkdirSync(dirname(path), { recursive: true });
    let release: () => Promise<void>;
    try {
      release = await lockfile.lock(path, LOCK_OPTIONS);
    } catch (error) {
      if (errorCode(error) === "ELOCKED") throw new SessionUiStateLockedError();
      throw error;
    }
    try {
      return edit();
    } finally {
      try {
        await release();
      } catch {
        // A compromised lock was already reported through onCompromised.
      }
    }
  });
}

export function getSessionUiStatePath(agentDir = getAgentDir()): string {
  return join(agentDir, STATE_FILENAME);
}

declare global {
  var __piWebSessionUiStateCache: SessionUiStateCache | undefined;
}

const cache = globalThis.__piWebSessionUiStateCache ??= { reads: new Map(), revisions: new Map() };
export const {
  readSessionUiState,
  getSessionUiStateRevision,
  updateSessionUiState,
  forgetSessionUiState,
} = createSessionUiStateStore({
  defaultPath: getSessionUiStatePath,
  nightlyFilename: previousName + "-session-state.json",
  readRegularFileText,
  withLock,
}, cache);

export function resetSessionUiStateCacheForTests(): void {
  cache.reads.clear();
  cache.revisions.clear();
}

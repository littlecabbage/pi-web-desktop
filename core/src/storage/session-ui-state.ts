import { renameSync, statSync, type Stats } from "node:fs";
import {
  emptySessionUiState,
  normalizeSessionUiState,
  type SessionUiState,
  type SessionUiStateRequest,
} from "@pi-web-desktop/contracts/session-ui-state";
import { hasSessionUiEntries, nextSessionUiState, type SessionUiChange } from "../sessions/ui-state.ts";
import { writePrivateFileAtomicSync } from "./atomic-file.ts";
import { seedSessionState, type LegacySessionSource } from "./seed-session-state.ts";

const MAX_BYTES = 4 * 1024 * 1024;
const KNOWN_KEYS = new Set(["version", "revision", "sessions", "projects", "projectOrder", "projectNames", "readAt", "__proto__"]);

interface SessionUiStateFiles extends LegacySessionSource {
  defaultPath(): string;
  withLock<T>(path: string, edit: () => T): Promise<T>;
}

interface CachedRead {
  mtimeMs: number;
  size: number;
  ino: number;
  state: SessionUiState;
}

export interface SessionUiStateCache {
  reads: Map<string, CachedRead>;
  /** Highest observed revision, even if the file is later removed or unreadable. */
  revisions: Map<string, number>;
}

function parseStateText(text: string) {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return;
  }
  const state = normalizeSessionUiState(raw);
  if (state) return { state, raw: raw as Record<string, unknown> };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function backUpCorruptFile(path: string): void {
  const backup = `${path}.corrupt-${Date.now()}`;
  try {
    renameSync(path, backup);
    console.warn(`[pi-web] ${path} could not be parsed; moved it to ${backup} and started from an empty session UI state`);
  } catch (error) {
    console.warn(`[pi-web] ${path} could not be parsed and could not be moved aside (${errorMessage(error)}); starting from an empty session UI state`);
  }
}

// Pins, archive times and reads belong to a private state file. A scan can
// rebuild the session index without ever resetting the user's choices.
export function createSessionUiStateStore(
  files: SessionUiStateFiles,
  cache: SessionUiStateCache = { reads: new Map(), revisions: new Map() },
) {
  function noteRevision(path: string, revision: number): void {
    if (revision > (cache.revisions.get(path) ?? -1)) cache.revisions.set(path, revision);
  }

  function remember(path: string, stats: Stats, state: SessionUiState): void {
    cache.reads.set(path, { mtimeMs: stats.mtimeMs, size: stats.size, ino: stats.ino, state });
  }

  // One stat per running poll. An atomic replace changes the inode even if
  // the size and the timestamp match. Only the store sees the cached object.
  function loadState(path: string): SessionUiState {
    let stats;
    try {
      stats = statSync(path);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
      cache.reads.delete(path);
      if (!seedSessionState(path, MAX_BYTES, files)) return emptySessionUiState();
      stats = statSync(path);
    }
    const cached = cache.reads.get(path);
    if (cached && cached.mtimeMs === stats.mtimeMs && cached.size === stats.size && cached.ino === stats.ino) {
      return cached.state;
    }
    // A concurrent replace after the stat costs one extra read on the next poll.
    const text = files.readRegularFileText(path, MAX_BYTES);
    if (text === undefined) {
      cache.reads.delete(path);
      return emptySessionUiState();
    }
    const parsed = parseStateText(text);
    if (parsed) {
      noteRevision(path, parsed.state.revision);
    } else {
      console.warn(`[pi-web] ${path} is not valid session UI state; reading it as empty until the next change sets it aside`);
    }
    const state = parsed?.state ?? emptySessionUiState();
    remember(path, stats, state);
    return state;
  }

  function readSessionUiState(path?: string): SessionUiState {
    try {
      return structuredClone(loadState(path ?? files.defaultPath()));
    } catch (error) {
      console.warn(`[pi-web] could not read the session UI state: ${errorMessage(error)}`);
      return emptySessionUiState();
    }
  }

  function getSessionUiStateRevision(path?: string): number | null {
    try {
      return loadState(path ?? files.defaultPath()).revision;
    } catch {
      return null;
    }
  }

  function editState(path: string, change: SessionUiChange): Promise<SessionUiState> {
    return files.withLock(path, () => {
      // Always read under the lock. Another process may have written after
      // the last poll or published the initial import while we were waiting.
      let text = files.readRegularFileText(path, MAX_BYTES);
      if (text === undefined && seedSessionState(path, MAX_BYTES, files)) text = files.readRegularFileText(path, MAX_BYTES);
      const parsed = text === undefined ? undefined : parseStateText(text);
      const corrupt = text !== undefined && !parsed;
      if (corrupt) backUpCorruptFile(path);
      const state = parsed?.state ?? {
        ...emptySessionUiState(),
        revision: (cache.revisions.get(path) ?? 0) + (corrupt ? 1 : 0),
      };
      const changed = nextSessionUiState(state, change, Date.now());
      // A corrupt document was moved away. Publish its reset even on a no-op.
      if (!changed && !corrupt) return state;
      const next = changed ?? state;
      const extras = Object.fromEntries(Object.entries(parsed?.raw ?? {}).filter(([key]) => !KNOWN_KEYS.has(key)));
      const document = {
        version: next.version,
        revision: next.revision,
        sessions: next.sessions,
        projects: next.projects,
        ...(next.projectOrder?.length ? { projectOrder: next.projectOrder } : {}),
        ...(next.projectNames && Object.keys(next.projectNames).length > 0 ? { projectNames: next.projectNames } : {}),
        ...(next.readAt && Object.keys(next.readAt).length > 0 ? { readAt: next.readAt } : {}),
        ...extras,
      };
      writePrivateFileAtomicSync(path, JSON.stringify(document, null, 2) + "\n");
      noteRevision(path, next.revision);
      try {
        remember(path, statSync(path), structuredClone(next));
      } catch {
        cache.reads.delete(path);
      }
      return next;
    });
  }

  async function updateSessionUiState(request: SessionUiStateRequest, path?: string): Promise<SessionUiState> {
    return editState(path ?? files.defaultPath(), request);
  }

  async function forgetSessionUiState(ids: Iterable<string>, path?: string): Promise<void> {
    const target = path ?? files.defaultPath();
    const wanted = [...new Set(ids)];
    // Deleting an unmarked session must not take the lock or create a file.
    if (!wanted.length || !hasSessionUiEntries(loadState(target), wanted)) return;
    await editState(target, { action: "forget", ids: wanted });
  }

  return { readSessionUiState, getSessionUiStateRevision, updateSessionUiState, forgetSessionUiState };
}

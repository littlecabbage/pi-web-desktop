import type { SessionInfo } from "@pi-web-desktop/contracts/sessions";
import type { ProjectInfo } from "../git/projects.ts";
import { projectIdentityKey } from "../git/project-identity.ts";
import { sessionPathKey } from "./session-path.ts";
import { scanSessionFileInfo, type ScannedSessionInfo } from "./scanner.ts";
import { searchSessionContents } from "./search.ts";

type Family = Exclude<SessionInfo["relation"], { kind: "fork" } | undefined>;
interface CatalogSources {
  scan(options?: { deferDetails?: boolean }): Promise<ScannedSessionInfo[]>;
  watchMembership(onChange: () => void): void;
  resolveProject(cwd: string): Promise<ProjectInfo>;
  rememberPath(id: string, file: string): void;
  readFamily(id: string, path: string): Family | null;
  firstMessage(text: string): string;
}

export interface CatalogCache {
  __piSessionListPromise?: Promise<SessionInfo[]>;
  __piSessionListPromiseGeneration?: number;
  __piSessionListGeneration?: number;
  __piSessionListCache?: { data: SessionInfo[]; ts: number; generation: number };
}

const SESSION_LIST_CACHE_TTL_MS = 30_000;

export function mergeSessionLists(
  persistedSessions: SessionInfo[],
  supplementalSessions: SessionInfo[],
): SessionInfo[] {
  const byId = new Map(supplementalSessions.map((session) => [session.id, session]));
  // A disk scan is authoritative once the JSONL exists. In particular, this
  // replaces a transient registry snapshot without briefly rendering two rows.
  for (const session of persistedSessions) byId.set(session.id, session);
  return [...byId.values()].sort((a, b) => b.modified.localeCompare(a.modified));
}

export function createSessionCatalog(cacheHost: CatalogCache, sources: CatalogSources) {
  async function attachSessionProjectInfo(sessions: SessionInfo[]): Promise<SessionInfo[]> {
    const uniqueCwds = [...new Set(sessions.map((s) => s.cwd).filter(Boolean))];
    const projectByCwd = new Map<string, ProjectInfo>();
    await Promise.all(uniqueCwds.map(async (cwd) => {
      projectByCwd.set(cwd, await sources.resolveProject(cwd));
    }));

    return sessions.map((session) => {
      const project = session.cwd ? projectByCwd.get(session.cwd) : undefined;
      const projectRoot = project?.projectRoot ?? session.cwd;
      return {
        ...session,
        projectRoot,
        projectKey: projectIdentityKey(projectRoot),
        ...(project?.branch ? { branch: project.branch } : {}),
        ...(project?.isWorktree ? { isWorktree: true } : {}),
      };
    });
  }

  // A scan returns the same row object until the file changes. Cache only its
  // family metadata. A parent path can resolve to a different ID on the next scan.
  const families = new WeakMap<ScannedSessionInfo, Family | null>();

  function familyOf(row: ScannedSessionInfo) {
    const cached = families.get(row);
    if (cached !== undefined) return cached;
    try {
      const relation = sources.readFamily(row.id, row.path);
      families.set(row, relation);
      return relation;
    } catch {
      // The file may have been removed or rewritten since the scan. Retry next time.
      return null;
    }
  }

  function mapScannedSession(
    scanned: ScannedSessionInfo,
    pathToId: Map<string, string>,
  ): SessionInfo {
    sources.rememberPath(scanned.id, scanned.path);
    const originSessionId = scanned.parentSessionPath ? pathToId.get(sessionPathKey(scanned.parentSessionPath)) : undefined;
    const relation = scanned.parentSessionPath
      ? familyOf(scanned) ?? { kind: "fork" as const, ...(originSessionId ? { originSessionId } : {}) }
      : undefined;
    const detailsPending = scanned.detailsPending === true;
    return {
      path: scanned.path,
      id: scanned.id,
      cwd: scanned.cwd,
      name: scanned.name,
      created: scanned.created.toISOString(),
      modified: scanned.modified.toISOString(),
      messageCount: scanned.messageCount,
      // A pending row has no first message yet; the placeholder would read as a
      // real "(no messages)" session until the details arrive.
      firstMessage: detailsPending && !scanned.firstMessage
        ? ""
        : sources.firstMessage(scanned.firstMessage || "(no messages)"),
      parentSessionId: originSessionId,
      ...(relation ? { relation } : {}),
      transient: false,
      ...(detailsPending ? { detailsPending: true } : {}),
    };
  }

  async function buildSessionList(scanned: ScannedSessionInfo[]): Promise<SessionInfo[]> {
    const pathToId = new Map<string, string>();
    for (const session of scanned) pathToId.set(sessionPathKey(session.path), session.id);
    return attachSessionProjectInfo(scanned.map((session) => mapScannedSession(session, pathToId)));
  }

  /**
   * One session's catalogue row, read the way listAllSessions() reads it
   * (project info, `modified` as the last message time), so the row a caller
   * shows at once is not moved by the next list refresh. Only the file itself
   * is scanned: a fork's `originSessionId` is the caller's to add.
   */
  async function readSessionInfo(filePath: string): Promise<SessionInfo | null> {
    const scanned = await scanSessionFileInfo(filePath);
    return scanned ? (await buildSessionList([scanned]))[0] ?? null : null;
  }

  async function loadAllSessions(): Promise<SessionInfo[]> {
    return buildSessionList(await sources.scan());
  }

  /**
   * Return a cheap catalogue for the first paint. Changed files contribute only
   * header/stat metadata; a normal listAllSessions() call hydrates the exact
   * counts, names, and first messages afterwards.
   */
  async function listSessionSummaries(): Promise<SessionInfo[]> {
    return buildSessionList(await sources.scan({ deferDetails: true }));
  }

  async function listAllSessions(options: { force?: boolean; allowStale?: boolean } = {}): Promise<SessionInfo[]> {
    if (options.force) invalidateSessionListCache();
    const generation = cacheHost.__piSessionListGeneration ?? 0;

    // Return cached result if still fresh (avoids re-scanning session files
    // and re-spawning git processes on every page load).
    const cache = cacheHost.__piSessionListCache;
    if (cache && cache.generation === generation && Date.now() - cache.ts < SESSION_LIST_CACHE_TTL_MS) {
      return cache.data;
    }

    // Callers that only need session metadata — mapping search hits onto sidebar
    // rows, for example — can take the previous scan and let the rebuild happen in
    // the background. A rebuild costs hundreds of milliseconds because it re-reads
    // every forked and subagent session, and it is triggered by ordinary agent
    // activity rather than by anything the caller did.
    if (options.allowStale && cache) {
      void listAllSessions().catch(() => undefined);
      return cache.data;
    }

    // Coalescing dedup: concurrent callers share the same in-flight promise
    // only while it belongs to the current cache generation.
    if (cacheHost.__piSessionListPromise && cacheHost.__piSessionListPromiseGeneration === generation) {
      return cacheHost.__piSessionListPromise;
    }

    const loadPromise = loadAllSessions().then((data) => {
      // If a mutation invalidated this scan, make this caller join (or start) a
      // scan for the current generation. Returning the stale result here made a
      // refresh race indistinguishable from a successful refresh.
      if ((cacheHost.__piSessionListGeneration ?? 0) !== generation) {
        return listAllSessions();
      }
      cacheHost.__piSessionListCache = { data, ts: Date.now(), generation };
      return data;
    });
    const trackedPromise = loadPromise.finally(() => {
      if (cacheHost.__piSessionListPromise === trackedPromise) {
        cacheHost.__piSessionListPromise = undefined;
        cacheHost.__piSessionListPromiseGeneration = undefined;
      }
    });

    cacheHost.__piSessionListPromise = trackedPromise;
    cacheHost.__piSessionListPromiseGeneration = generation;
    return trackedPromise;
  }

  function invalidateSessionListCache(): void {
    cacheHost.__piSessionListGeneration = (cacheHost.__piSessionListGeneration ?? 0) + 1;
    // The previous scan is kept, not discarded: it is no longer fresh, but it is
    // still a complete catalogue apart from sessions created moments ago. Callers
    // that pass `allowStale` read it instead of paying for a rebuild.
  }

  function getSessionListVersion(): number {
    // Session files another process (the pi CLI) creates or deletes bump no
    // version. Every poll of the version may start a filename check instead.
    sources.watchMembership(invalidateSessionListCache);
    return cacheHost.__piSessionListGeneration ?? 0;
  }

  async function list(options: { summary: boolean; force: boolean }, liveRows: () => SessionInfo[]) {
    const persisted = options.summary ? listSessionSummaries() : listAllSessions({ force: options.force });
    // A mutation during this scan must still trigger the client's next refresh.
    const sessionListVersion = getSessionListVersion();
    const [disk, live] = await Promise.all([persisted, attachSessionProjectInfo(liveRows())]);
    return { sessions: mergeSessionLists(disk, live), sessionListVersion };
  }

  async function search(query: string, signal: AbortSignal) {
    // Search against the most recent complete listing while a stale one rebuilds.
    const sessions = query && !signal.aborted ? await listAllSessions({ allowStale: true }) : [];
    return searchSessionContents(sessions, query, signal);
  }

  return {
    attachSessionProjectInfo, readSessionInfo, listAllSessions, listSessionSummaries,
    invalidateSessionListCache, getSessionListVersion, list, search,
  };
}

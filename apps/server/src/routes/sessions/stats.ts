import { getRpcSession } from "../../services/agent/rpc-manager.ts";
import { getSessionSettings, openSessionManager, resolveSessionPath } from "@pi-web-desktop/pi-runtime/sessions/session-reader";
import { computeSessionStats, MAX_SESSION_STATS_IDS, SESSION_STATS_BATCH_SIZE, type SessionUsageSummary } from "@pi-web-desktop/session-content/session-stats";
import { computeSessionTotalActiveMs } from "@pi-web-desktop/core/sessions/session-timing";
import { sideOwnEntries } from "@pi-web-desktop/pi-runtime/sessions/side";
import { NO_STORE, readSessionIdsRequest } from "../../http/session-ids-request.ts";

// The agent switcher's per-agent usage: the totals the stats popover shows,
// for the main session and each subagent at once. Reads like
// GET /api/sessions/[id] (a live wrapper's entries, else the cached file) and
// never starts an AgentSession. The switcher polls this while an agent runs,
// so a summary is reused until its session gains an entry.

type SessionManagerLike = ReturnType<typeof openSessionManager>;

interface CachedSummary {
  entryCount: number;
  lastEntryId: string | undefined;
  leafId: string | null;
  summary: SessionUsageSummary;
}

const summaries = new WeakMap<SessionManagerLike, CachedSummary>();

async function readSummary(id: string): Promise<SessionUsageSummary | null> {
  const rpc = getRpcSession(id);
  let sm: SessionManagerLike;
  if (rpc?.isAlive()) {
    sm = rpc.inner.sessionManager as SessionManagerLike;
  } else {
    const path = await resolveSessionPath(id);
    if (!path) return null;
    sm = openSessionManager(path);
  }
  const entries = sm.getEntries();
  const lastEntryId = (entries[entries.length - 1] as { id?: string } | undefined)?.id;
  const leafId = sm.getLeafId();
  const cached = summaries.get(sm);
  if (cached && cached.entryCount === entries.length && cached.lastEntryId === lastEntryId && cached.leafId === leafId) return cached.summary;

  const ownEntries = sideOwnEntries(entries);
  const stats = computeSessionStats(ownEntries);
  const summary: SessionUsageSummary = {
    tokens: stats.tokens,
    cost: stats.cost,
    toolCalls: stats.toolCalls,
    totalActiveMs: computeSessionTotalActiveMs(ownEntries as typeof entries),
    ...getSessionSettings(entries, leafId),
  };
  summaries.set(sm, { entryCount: entries.length, lastEntryId, leafId, summary });
  return summary;
}

// POST /api/sessions/stats - body { ids: string[] } (at most MAX_SESSION_STATS_IDS).
// Answers { stats: { [id]: SessionUsageSummary } }; an id not found is left out.
// Long requests yield between SESSION_STATS_BATCH_SIZE groups so other routes can run.
export async function POST(req: Request) {
  const ids = await readSessionIdsRequest(req, MAX_SESSION_STATS_IDS);
  if (ids instanceof Response) return ids;

  const stats: Record<string, SessionUsageSummary> = {};
  const uniqueIds = [...new Set(ids)];
  for (const [index, id] of uniqueIds.entries()) {
    try {
      const summary = await readSummary(id);
      if (summary) stats[id] = summary;
    } catch {
      // Malformed or concurrently removed session: leave it out.
    }
    if ((index + 1) % SESSION_STATS_BATCH_SIZE === 0 && index + 1 < uniqueIds.length) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  }
  return Response.json({ stats }, { headers: NO_STORE });
}

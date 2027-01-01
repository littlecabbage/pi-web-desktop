import { existsSync, statSync } from "node:fs";
import type { SessionEntry } from "@pi-web-desktop/session-content/types";
import {
  attachSessionProjectInfo,
  openSessionManager,
  resolveSessionPath,
  resolveSessionIdByPath,
  invalidateSessionListCache,
  branchHolds,
  buildSessionContext,
  catalogFirstMessage,
} from "@pi-web-desktop/pi-runtime/sessions/session-reader";
import { getLiveRpcSession, renameRpcSession, subagentDisplayStatus } from "../agent/rpc-manager.ts";
import { isBlankUserMessage } from "@pi-web-desktop/session-content/message-display";
import { projectTreeForResponse, toSummaryTree } from "@pi-web-desktop/session-content/project-tree";
import { readEntryLabels } from "@pi-web-desktop/session-content/entry-labels";
import { computeSessionTotalActiveMs } from "@pi-web-desktop/core/sessions/session-timing";
import { computeSessionStats } from "@pi-web-desktop/session-content/session-stats";
import type { ServerPerf } from "../perf.ts";
import { computeSessionRevision } from "@pi-web-desktop/core/sessions/session-revision";
import { readSubagentRun, readSubagentSessionResources } from "@pi-web-desktop/pi-runtime/tools/subagents";
import { sideOwnEntries } from "@pi-web-desktop/pi-runtime/sessions/side";
import { readSessionToolSelection } from "@pi-web-desktop/pi-runtime/tools/session-tool-selection";
import { attachTranscriptNotices, readSessionTranscriptNotices } from "@pi-web-desktop/pi-runtime/sessions/transcript-notices-server";
import { sessionFamily } from "@pi-web-desktop/pi-runtime/sessions/live";
import { renameStoredSession } from "@pi-web-desktop/pi-runtime/sessions/manager";

// Only a forced refresh probes for another pi process's writes. An active
// turn keeps its manager until the wrapper can be evicted safely.
async function readSource(id: string, force: boolean) {
  const live = getLiveRpcSession(id);
  const wrapperRebuilt = force && !!live?.evictIfDiskAhead();
  if (live && !wrapperRebuilt) {
    const sm = live.inner.sessionManager;
    return { sm, liveRpc: live, filePath: live.sessionFile || sm.getSessionFile() || "", wrapperRebuilt };
  }
  const path = await resolveSessionPath(id);
  if (!path) return null;
  const sm = openSessionManager(path);
  return { sm, liveRpc: undefined, filePath: sm.getSessionFile() || path, wrapperRebuilt };
}

interface PageOptions {
  tail: number;
  deferThinking: boolean;
  deferToolResultImages: boolean;
  deferUploads: boolean;
}

// Detail uses the first text block of the first nonblank user message.
function firstMessage(entries: readonly SessionEntry[]): string {
  for (const entry of entries) {
    if (entry.type !== "message" || entry.message.role !== "user" || isBlankUserMessage(entry.message)) continue;
    const content = entry.message.content;
    if (typeof content === "string") return content;
    if (Array.isArray(content)) return content.find(block => block.type === "text")?.text || "(no messages)";
    break;
  }
  return "(no messages)";
}

export async function sessionDetail(
  id: string,
  options: PageOptions & { force: boolean; summaryTree: boolean },
  perf?: Pick<ServerPerf, "span">,
) {
  const source = await readSource(id, options.force);
  if (!source) return null;
  const { sm, liveRpc, filePath, wrapperRebuilt } = source;
  const { summaryTree, deferThinking, deferToolResultImages, deferUploads, tail } = options;
  perf?.span("open");
  const entries = sm.getEntries();
  const leafId = sm.getLeafId();
  const tree = summaryTree
    ? toSummaryTree(projectTreeForResponse(sm.getTree()))
    : projectTreeForResponse(sm.getTree());
  // Beside the tree, not in it: the projection folds an entry into its chain, and the summary keeps no labels.
  const labels = readEntryLabels(entries, (entryId) => sm.getLabel(entryId));
  perf?.span("tree");
  // pi's notices.* (#1265): cache, cost and provider notices on the messages they follow.
  const transcriptNotices = readSessionTranscriptNotices({
    entries,
    cwd: sm.getHeader()?.cwd ?? "",
    leafId,
    models: liveRpc?.inner.modelRuntime,
  });
  const context = attachTranscriptNotices(buildSessionContext(entries, leafId, {
    deferThinking,
    deferToolResultImages,
    deferUploads,
    tail,
    sessionId: id,
  }), transcriptNotices);
  perf?.span("context");
  const ownEntries = sideOwnEntries(entries);
  const totalActiveMs = computeSessionTotalActiveMs(ownEntries);
  // Cumulative usage over ALL entries, including history compacted away —
  // the same aggregation the SDK's getSessionStats() uses. Lets the client
  // keep monotonic token/cost counters across compaction and page reloads.
  const stats = computeSessionStats(ownEntries);
  perf?.span("stats");
  // Opaque freshness token for the session view cache. Derived from the
  // disk fingerprint and the actual read source; null tells the client the
  // snapshot is unstable and must not be cached as fresh.
  const latestEntry = entries[entries.length - 1] as { id?: string } | undefined;
  const snapshotRevision = computeSessionRevision({
    filePath,
    // The notices switch changes the messages without touching the file.
    sourceId: `${liveRpc ? `runtime:${String(liveRpc.inner.sessionId)}` : "disk"}${transcriptNotices ? "+notices" : ""}`,
    entryCount: entries.length,
    latestEntryId: typeof latestEntry?.id === "string" ? latestEntry.id : null,
    leafId: leafId ?? null,
  });
  const sessionName = sm.getSessionName();
  const header = sm.getHeader();
  let modified = header?.timestamp ?? new Date().toISOString();
  try { modified = statSync(filePath).mtime.toISOString(); } catch { /* use header timestamp */ }
  const parentSessionId = header?.parentSession
    ? await resolveSessionIdByPath(header.parentSession)
    : undefined;
  const family = header && sessionFamily(entries, header.id, filePath, readSubagentRun);
  if (header && family?.kind === "subagent") family.status = subagentDisplayStatus(header.id, family.status);
  const toolNames = readSubagentSessionResources(entries)?.tools
    ?? readSessionToolSelection(entries);
  const info = header ? (await attachSessionProjectInfo([{
    path: filePath,
    id: header.id,
    cwd: header.cwd ?? "",
    name: sessionName,
    created: header.timestamp,
    modified,
    messageCount: stats.totalMessages,
    // A title, as in the session list: a pasted first prompt would go out whole with every read.
    firstMessage: catalogFirstMessage(firstMessage(entries)),
    parentSessionId,
    ...(family
      ? { relation: family }
      : header.parentSession
        ? { relation: { kind: "fork" as const, ...(parentSessionId ? { originSessionId: parentSessionId } : {}) } }
        : {}),
    transient: !filePath || !existsSync(filePath),
  }]))[0] : null;

  return {
    sessionId: id,
    filePath,
    info,
    leafId,
    tree,
    ...(summaryTree ? { treeFormat: "summary" as const } : {}),
    snapshotRevision,
    context,
    stats,
    totalActiveMs,
    ...(labels ? { labels } : {}),
    ...(toolNames !== undefined ? { toolNames } : {}),
    ...(wrapperRebuilt ? { wrapperRebuilt: true } : {}),
  };
}

export async function sessionPage(id: string, options: PageOptions & { leafId?: string; before?: string; through?: string }) {
  const source = await readSource(id, false);
  if (!source) return null;
  const { sm, liveRpc } = source;
  const { before, leafId, through, deferThinking, deferToolResultImages, deferUploads, tail } = options;
  // `before` is the oldest entry already on the client; fetch its ancestors
  // only (excludeLeaf) so prepending the page does not duplicate `before`.
  const entries = sm.getEntries();
  // Without a leaf, pi's own, as the full read walks from: the reply names it.
  const branchLeafId = leafId ?? sm.getLeafId();
  // A hit on another branch: no page, rather than the whole branch searched for it.
  if (through && !branchHolds(entries, before ?? branchLeafId, through)) {
    return { context: null, tail, before: before ?? null, leafId: branchLeafId };
  }
  const transcriptNotices = readSessionTranscriptNotices({
    entries,
    cwd: sm.getHeader()?.cwd ?? "",
    leafId: branchLeafId,
    models: liveRpc?.inner.modelRuntime,
  });
  const context = attachTranscriptNotices(buildSessionContext(entries, before ?? branchLeafId, {
    deferThinking,
    deferToolResultImages,
    deferUploads,
    tail,
    excludeLeaf: Boolean(before),
    through,
    sessionId: id,
  }), transcriptNotices);

  return { context, tail, before: before ?? null, leafId: branchLeafId };
}

export async function renameSession(id: string, name: string) {
  const filePath = await resolveSessionPath(id);
  return renameRpcSession(id, name, () => {
    if (!filePath) return false;
    renameStoredSession(filePath, name);
    invalidateSessionListCache();
    return true;
  });
}

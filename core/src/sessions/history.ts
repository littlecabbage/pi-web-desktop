import { getBlankExchanges, getTurnAnchors, isEmptyReply, type TurnAnchorMessage } from "@pi-web-desktop/contracts/turns";

interface HistoryEntry {
  id: string;
  parentId: string | null;
  type: string;
  message?: { role: string; content?: unknown; stopReason?: string };
}

interface PageWindow {
  tail?: number;
  excludeLeaf?: boolean;
  through?: string;
}

// Keep the raw branch in Core. The host projects pi entries to turn markers
// for the minimap, and converts only the visible page to display messages.
export function historyPage<E extends HistoryEntry, M extends TurnAnchorMessage>(
  entries: readonly E[],
  leafId: string | null | undefined,
  options: PageWindow,
  turnAnchorShape: (entry: E) => TurnAnchorMessage | null,
  render: (entry: E) => M | null,
) {
  const { tail, excludeLeaf, through } = options;
  // History pages retain the original branch order, including compacted messages.
  // SDK context filtering can drop a page's messages when firstKeptEntryId is outside it.
  const sliced = leafId === null ? [] : sliceActiveBranch(
    entries, leafId ?? null, tail && tail > 0 ? tail : entries.length, excludeLeaf, through,
  );
  const hasMore = Boolean(tail && tail > 0 && sliced[0]?.parentId);
  const turnsBefore = hasMore ? countTurnsBefore(entries, sliced, turnAnchorShape) : 0;

  // Convert messages and their IDs together to keep fork/navigation targets aligned.
  const converted: { message: M; entryId: string }[] = [];
  for (const entry of sliced) {
    const message = render(entry);
    if (message) converted.push({ message, entryId: entry.id });
  }
  const blank = getBlankExchanges(converted.map(({ message }) => message));
  const shown = converted.filter((_, idx) => !blank[idx]);

  return {
    messages: shown.map(({ message }) => message),
    entryIds: shown.map(({ entryId }) => entryId),
    oldestEntryId: sliced[0]?.id ?? null,
    hasMore,
    turnsBefore,
  };
}

/**
 * Turns on the branch above a page (`page[0]` is its oldest entry): the anchors
 * the chat would group by (#791), from getTurnAnchors() over the branch down to
 * the page's end. The minimap numbers loaded turns from it, so a turn keeps its
 * number as older pages load. An anchor at the page's start that only the reply
 * above it makes one (an extension's message that opened a run) counts too:
 * the chat has no reply above its first message, so it shows that turn as the
 * page's leading segment, like a turn whose anchor is on the page above.
 */
function countTurnsBefore<E extends HistoryEntry>(
  entries: readonly E[], page: readonly E[], turnAnchorShape: (entry: E) => TurnAnchorMessage | null,
): number {
  const byId = new Map<string, E>();
  for (const e of entries) byId.set(e.id, e);
  const above: TurnAnchorMessage[] = [];
  let current = page[0]?.parentId ? byId.get(page[0].parentId) : undefined;
  while (current) {
    const shape = turnAnchorShape(current);
    if (shape) above.push(shape);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  above.reverse();
  const shown = page.map(turnAnchorShape).filter((shape): shape is TurnAnchorMessage => shape !== null);
  // Left out as historyPage() leaves them out of the pages.
  const blank = getBlankExchanges([...above, ...shown]);
  const aboveShown = above.filter((_, idx) => !blank[idx]);
  const pageShown = shown.filter((_, idx) => !blank[above.length + idx]);
  const onBranch = getTurnAnchors([...aboveShown, ...pageShown]);
  const onPage = getTurnAnchors(pageShown);
  let turns = 0;
  for (let idx = 0; idx < onBranch.length; idx++) {
    if (onBranch[idx] && (idx < aboveShown.length || !onPage[idx - aboveShown.length])) turns++;
  }
  return turns;
}

/**
 * Entry that renders as a standalone visible message in the chat window:
 * user / assistant messages plus the compaction divider. toolResult entries,
 * hidden custom messages and session meta render as attachments or nothing,
 * so they must not consume the `tail` budget — counting raw entries starves
 * user messages out of the window in agent-heavy sessions (a 50-entry window
 * over a tool-heavy session can hold a single user message).
 */
function countsTowardTail(entry: HistoryEntry): boolean {
  if (entry.type === "compaction") return true;
  if (entry.type !== "message") return false;
  const role = entry.message?.role;
  return role === "user" || role === "assistant";
}

/**
 * Raw-entry ceiling for one page, so a span of tool traffic with few visible
 * anchors cannot balloon the payload. Scaled with `tail`; older history still
 * pages in via `before`.
 */
const MIN_RAW_WINDOW_ENTRIES = 200;
const rawWindowCap = (tail: number) => Math.max(MIN_RAW_WINDOW_ENTRIES, tail * 6);

/**
 * Extract the ancestor chain from `leafId` back toward the root, capped at
 * `tail` visible entries (most-recent first after the final reverse).
 * Iterative: a linear session's chain length equals its entry count, so a
 * recursive walk would overflow the stack. The result is still a valid prefix
 * of the active branch — older history is loaded on demand via pagination.
 */
export function sliceActiveBranch<E extends HistoryEntry>(
  entries: readonly E[],
  leafId: string | null,
  tail: number,
  excludeLeaf = false,
  through?: string,
): readonly E[] {
  if (tail <= 0) return entries;
  const byId = new Map<string, E>();
  for (const e of entries) byId.set(e.id, e);

  let leaf = leafId ? byId.get(leafId) : entries[entries.length - 1];
  // Pagination: `before` is the oldest entry already loaded, so the next page
  // must start at its parent to avoid duplicating `before` when prepended.
  if (excludeLeaf) leaf = leaf?.parentId ? byId.get(leaf.parentId) : undefined;
  if (!leaf) return [];
  const chain: E[] = [];
  let current: E | undefined = leaf;
  let visible = 0;
  const rawCap = rawWindowCap(tail);
  // With `through`, the page goes down to that entry whatever its size, and the window counts from there.
  let reached = !through;
  let windowStart = 0;
  while (current) {
    if (current.id === through) {
      reached = true;
      visible = 0;
      windowStart = chain.length;
    }
    chain.push(current);
    if (countsTowardTail(current)) visible++;
    // Never between an empty reply and what it answers: getBlankExchanges() reads the two together.
    const splitsExchange = current.type === "message" && current.message && isEmptyReply(current.message);
    if (reached && (visible >= tail || chain.length - windowStart >= rawCap) && !splitsExchange) break;
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  chain.reverse();
  return chain;
}

/** Whether `entryId` is `fromId` or one of its ancestors. */
export function branchHolds(entries: readonly Pick<HistoryEntry, "id" | "parentId">[], fromId: string | null, entryId: string): boolean {
  const parents = new Map<string, string | null>();
  for (const e of entries) parents.set(e.id, e.parentId);
  for (let id = fromId; id; id = parents.get(id) ?? null) {
    if (id === entryId) return true;
  }
  return false;
}

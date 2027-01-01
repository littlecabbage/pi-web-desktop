import { type SessionFamily } from "@pi-web-desktop/contracts/session-family";
import { type ProjectMovePosition } from "@pi-web-desktop/contracts/session-ui-state";

export type SidebarLayout = "desktop" | "mobile";
/** Families grouped by project (the default), or one list across projects, newest first. */
export type SidebarListMode = "projects" | "recent";
/** The recent list's date sections, top to bottom. */
export type RecentSection = "today" | "yesterday" | "week" | "earlier";
export const RECENT_SECTIONS: readonly RecentSection[] = ["today", "yesterday", "week", "earlier"];
type SidebarRowKind =
  | "pinned-header" | "session" | "pinned-more" | "group" | "group-more" | "group-empty" | "projects-more"
  | "recent-header" | "spacer" | "footer-open" | "footer-archived" | "archive-group";

/**
 * The sidebar's two row sizes, apps/web/src/styles/typography.css's --row-height and
 * --row-height-compact ("mobile" is the touch layout: a phone or a coarse
 * pointer, the CSS tokens' query).
 */
export const ROW_SIZES: Record<SidebarLayout, { regular: number; compact: number }> = {
  desktop: { regular: 32, compact: 24 },
  mobile: { regular: 44, compact: 36 },
};

function rowHeightsFor({ regular, compact }: { regular: number; compact: number }): Record<SidebarRowKind, number> {
  return { "pinned-header": regular, session: regular, "pinned-more": compact, group: regular, "group-more": compact, "group-empty": regular, "projects-more": compact, "recent-header": regular, spacer: 14, "footer-open": regular, "footer-archived": regular, "archive-group": regular };
}

/**
 * Per-kind row heights: one rhythm. Session rows, the section headers (a
 * project's, the pinned section's, a date's, the archive's projects), the empty
 * group's note and the footer are the regular size; "show more" is compact. A
 * spacer opens the list and parts the pinned section from the groups, one
 * group from the next and the groups from the footer.
 */
export const SIDEBAR_ROW_HEIGHTS: Record<SidebarLayout, Record<SidebarRowKind, number>> = {
  desktop: rowHeightsFor(ROW_SIZES.desktop),
  mobile: rowHeightsFor(ROW_SIZES.mobile),
};
export const PROJECT_VISIBLE_LIMIT = 5;
export const PROJECT_SHOW_MORE_STEP = 3;
export const GROUP_VISIBLE_LIMIT = 6;
export const PINNED_VISIBLE_LIMIT = 8;
/** How many more families each "show more" click reveals. */
export const SHOW_MORE_STEP = 20;
/** `moreShown` entry for the pinned section's "show more". */
export const PINNED_MORE_KEY = "pinned";

/**
 * `name` is what the sidebar shows: the user's display name for the project
 * (`customName`, from its group menu's Rename…), else its folder's name.
 */
export interface SidebarProject { key: string; root: string; name: string; customName: string | null; pinned: boolean; current: boolean }
export interface SidebarFamilyStatus { running: boolean; awaiting: boolean; unread: boolean; selected: boolean; transient: boolean }
/** Where a session row is: the pinned section, its project's group, the recent list, the archive view. */
export type SessionRowContext = "pinned" | "group" | "recent" | "archive";

// A folded header's counts follow its rows' right column: a family awaiting
// input counts as awaiting, not running.
export type SidebarRow =
  | { kind: "pinned-header"; key: "pinned-header"; count: number; collapsed: boolean; running: number; awaiting: number; unread: number }
  | { kind: "session"; key: string; family: SessionFamily; context: SessionRowContext; project: SidebarProject; status: SidebarFamilyStatus }
  | { kind: "pinned-more"; key: "pinned-more"; hidden: number; canShowLess: boolean; nextShown: number }
  | { kind: "group"; key: string; project: SidebarProject; expanded: boolean; running: number; awaiting: number; unread: number }
  | { kind: "group-more"; key: string; projectKey: string; hidden: number; canShowLess: boolean; nextShown: number }
  | { kind: "group-empty"; key: string; project: SidebarProject }
  | { kind: "projects-more"; key: "projects-more"; hidden: number }
  | { kind: "recent-header"; key: `recent:${RecentSection}`; section: RecentSection; count: number; collapsed: boolean; running: number; awaiting: number; unread: number }
  | { kind: "spacer"; key: "top-spacer" | "pinned-spacer" | "footer-spacer" | `group-spacer:${string}` | `recent-spacer:${RecentSection}` }
  | { kind: "footer-open"; key: "footer-open" }
  | { kind: "footer-archived"; key: "footer-archived"; count: number }
  | { kind: "archive-group"; key: string; project: SidebarProject; count: number; expanded: boolean };

/** Prefix sums of row heights: length rows.length + 1, offsets[0] = 0. */
export function getRowOffsets(rows: readonly SidebarRow[], layout: SidebarLayout): number[] {
  const heights = SIDEBAR_ROW_HEIGHTS[layout];
  const offsets = new Array<number>(rows.length + 1);
  offsets[0] = 0;
  for (let index = 0; index < rows.length; index++) {
    offsets[index + 1] = offsets[index] + heights[rows[index].kind];
  }
  return offsets;
}

/**
 * One project group as it is laid out: from its header row to the bottom of
 * its last row (its sessions, "show more", the empty note). `gapAbove` and
 * `gapBelow` are the spacer rows that part it from what is next to it: the
 * pinned section above the first, another group, the footer below the last.
 * Two neighbours share the spacer between them.
 */
export interface GroupBlock { key: string; pinned: boolean; top: number; bottom: number; gapAbove: number; gapBelow: number }

/** A row that belongs to the group above it. */
function isGroupMemberRow(row: SidebarRow): boolean {
  return row.kind === "group-more" || row.kind === "group-empty" || (row.kind === "session" && row.context === "group");
}

/** The group blocks of `rows`, top to bottom. */
export function groupBlocks(rows: readonly SidebarRow[], offsets: readonly number[]): GroupBlock[] {
  const blocks: GroupBlock[] = [];
  let index = 0;
  while (index < rows.length) {
    const row = rows[index];
    if (row.kind !== "group") {
      index++;
      continue;
    }
    let above = index;
    while (above > 0 && rows[above - 1].kind === "spacer") above--;
    let end = index + 1;
    while (end < rows.length && isGroupMemberRow(rows[end])) end++;
    let below = end;
    while (below < rows.length && rows[below].kind === "spacer") below++;
    blocks.push({
      key: row.project.key,
      pinned: row.project.pinned,
      top: offsets[index],
      bottom: offsets[end],
      gapAbove: offsets[index] - offsets[above],
      gapBelow: offsets[below] - offsets[end],
    });
    index = end;
  }
  return blocks;
}

/** Where a dragged group would go: next to `anchorKey`, with its drop line at `lineY` (content coordinates). */
export interface GroupDrop { anchorKey: string; position: ProjectMovePosition; lineY: number }

/** The line's 6px dot is centred on it: this low, at the top of the list, it is still whole. */
const DROP_LINE_MIN_Y = 3;

/**
 * The drop target for a group dragged to content position `y`. Only the
 * dragged group's band counts (a drag never crosses from pinned projects to
 * the others), so a pointer above the band (the pinned section) means its
 * top and one below it (the footer) its bottom. The dragged block goes
 * before the first other block whose middle is below `y`. Null when that is
 * where it already is, or the band has no other group. Works from the rows
 * and offsets alone: collapsed groups, "show more" and rows not mounted
 * count as laid out. The line sits in the middle of the spacer it marks
 * (between two groups, after the pinned section or before the footer), and
 * never so high that its dot leaves the list.
 */
export function groupDropAt(blocks: readonly GroupBlock[], draggedKey: string, y: number): GroupDrop | null {
  const dragged = blocks.find((block) => block.key === draggedKey);
  if (!dragged) return null;
  const band = blocks.filter((block) => block.pinned === dragged.pinned);
  const from = band.indexOf(dragged);
  const others = band.filter((block) => block !== dragged);
  if (others.length === 0) return null;
  const to = others.filter((block) => (block.top + block.bottom) / 2 < y).length;
  if (to === from) return null;
  const last = others[others.length - 1];
  const lineY = Math.max(DROP_LINE_MIN_Y, to < others.length ? others[to].top - others[to].gapAbove / 2 : last.bottom + last.gapBelow / 2);
  return to > 0
    ? { anchorKey: others[to - 1].key, position: "after", lineY }
    : { anchorKey: others[0].key, position: "before", lineY };
}

/**
 * Move up / Move down in a group's menu: the move that swaps `key` with its
 * neighbour in its band (`projects` in group order). Null at the band's edge.
 */
export function adjacentProjectMove(
  projects: readonly SidebarProject[],
  key: string,
  direction: "up" | "down",
): { anchorKey: string; position: ProjectMovePosition } | null {
  const project = projects.find((item) => item.key === key);
  if (!project) return null;
  const band = projects.filter((item) => item.pinned === project.pinned);
  const index = band.indexOf(project);
  const neighbour = band[direction === "up" ? index - 1 : index + 1];
  if (!neighbour) return null;
  return { anchorKey: neighbour.key, position: direction === "up" ? "before" : "after" };
}

export { autoScrollDelta } from "@pi-web-desktop/component-sdk/drag";

/** Where the drag ghost goes; one coordinate space for all (the hook uses the page's). */
interface GhostPlacement {
  pointerY: number;
  /** The drop line, or null without a drop target. */
  lineY: number | null;
  ghostHeight: number;
  /** Space kept between the ghost and the pointer. */
  pointerGap: number;
  /** Space kept between the ghost and the drop line. */
  lineGap: number;
  /** The list's visible top. */
  minTop: number;
  /** The lowest top that keeps the ghost in the list: its visible bottom less ghostHeight. */
  maxTop: number;
}

/**
 * The drag ghost's top while a group is dragged. It follows the pointer, its
 * bottom `pointerGap` above it, and moves only as far as keeping clear of the
 * pointer and the drop line (`lineGap`) and inside the list takes: to the
 * nearest top that does. A line far from the pointer leaves it where it is;
 * a line just above the pointer puts it above the line, or below the pointer
 * when there is no room up there; at the list's top it goes below the
 * pointer, and below the line too when that is just under the pointer. A
 * line outside the visible box is scrolled away and cannot be covered: only
 * the pointer counts, as without a drop target. Only a list too short to
 * hold the ghost clear of both puts it over the pointer (over the line only
 * when no top in the list keeps clear of it), and one shorter than the ghost
 * keeps its top.
 */
export function ghostTopFor({ pointerY, lineY, ghostHeight, pointerGap, lineGap, minTop, maxTop }: GhostPlacement): number {
  const bottom = Math.max(minTop, maxTop);
  const wanted = pointerY - pointerGap - ghostHeight;
  const line = lineY !== null && lineY >= minTop && lineY <= bottom + ghostHeight ? lineY : null;
  const inList = (top: number) => top >= minTop && top <= bottom;
  // Tops at which the ghost comes closer than its gap to the pointer or the line.
  const nearPointer = (top: number) => top > wanted && top < pointerY + pointerGap;
  const nearLine = (top: number) => line !== null && top > line - lineGap - ghostHeight && top < line + lineGap;
  // The nearest top that fits is the one the pointer wants or one at the edge
  // of what it keeps clear of; on a tie the first listed, above before below.
  const candidates = line === null
    ? [wanted, minTop, pointerY + pointerGap, bottom]
    : [wanted, line - lineGap - ghostHeight, minTop, pointerY + pointerGap, line + lineGap, bottom];
  const nearest = (fits: (top: number) => boolean): number | null => {
    let best: number | null = null;
    for (const top of candidates) {
      if (fits(top) && (best === null || Math.abs(top - wanted) < Math.abs(best - wanted))) best = top;
    }
    return best;
  };
  return nearest((top) => inList(top) && !nearPointer(top) && !nearLine(top))
    ?? nearest((top) => inList(top) && !nearLine(top))
    ?? Math.min(bottom, Math.max(minTop, wanted));
}

const UNMEASURED_VIEWPORT_HEIGHT = 600;

/**
 * Indices to render: rows intersecting [scrollTop - overscanPx,
 * scrollTop + viewportHeight + overscanPx] (an unmeasured viewport of 0 counts
 * as 600px), plus every valid index in `keepMounted`. Sorted and unique.
 */
export function getVisibleRowIndices(
  offsets: readonly number[],
  scrollTop: number,
  viewportHeight: number,
  overscanPx: number,
  keepMounted: readonly number[] = [],
): number[] {
  const count = Math.max(0, offsets.length - 1);
  const top = Number.isFinite(scrollTop) ? Math.max(0, scrollTop) : 0;
  const height = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : UNMEASURED_VIEWPORT_HEIGHT;
  const overscan = Number.isFinite(overscanPx) && overscanPx > 0 ? overscanPx : 0;
  const windowStart = top - overscan;
  const windowEnd = top + height + overscan;

  // First row whose bottom edge is below windowStart.
  let low = 0;
  let high = count;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (offsets[mid + 1] > windowStart) high = mid;
    else low = mid + 1;
  }
  const first = low;

  // First row whose top edge is at or past windowEnd; the range ends before it.
  low = first;
  high = count;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (offsets[mid] >= windowEnd) high = mid;
    else low = mid + 1;
  }
  const end = low;

  const indices: number[] = [];
  for (let index = first; index < end; index++) indices.push(index);
  if (keepMounted.length === 0) return indices;

  const extra = keepMounted.filter((index) => Number.isInteger(index) && index >= 0 && index < count && (index < first || index >= end));
  if (extra.length === 0) return indices;
  return [...new Set([...indices, ...extra])].sort((a, b) => a - b);
}

/**
 * The scrollTop that brings row `index` into a viewport of `viewportHeight`
 * now scrolled to `scrollTop`: centred when it is partly or wholly out of
 * view, null when it is already in view (or there is no such row). With
 * `block` "start" the row goes to the top unless it is there already (the
 * browser clamps a list too short to put it there). With "nearest" a row
 * partly in view moves only as far as it takes to show it whole (its top
 * first when it is taller than the viewport): a click on a row cut by an
 * edge never moves it from under the pointer by half the list.
 */
export function revealScrollTop(
  offsets: readonly number[],
  index: number,
  scrollTop: number,
  viewportHeight: number,
  block?: "start" | "nearest",
): number | null {
  if (!Number.isInteger(index) || index < 0 || index >= offsets.length - 1) return null;
  const top = offsets[index];
  const bottom = offsets[index + 1];
  if (block === "start") return top === scrollTop ? null : top;
  if (top >= scrollTop && bottom <= scrollTop + viewportHeight) return null;
  if (block === "nearest" && bottom > scrollTop && top < scrollTop + viewportHeight) {
    return top < scrollTop || bottom - top > viewportHeight ? top : bottom - viewportHeight;
  }
  return Math.max(0, top - Math.max(0, (viewportHeight - (bottom - top)) / 2));
}

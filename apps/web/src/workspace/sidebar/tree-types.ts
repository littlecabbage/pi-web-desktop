import type { MouseEvent as ReactMouseEvent } from "react";
import type { SessionFamily } from "@pi-web-desktop/contracts/session-family";
import type { ProjectMovePosition } from "@pi-web-desktop/contracts/session-ui-state";
import type { RecentSection, SidebarLayout, SidebarProject, SidebarRow } from "@web/workspace/sidebar/session-tree";
import type { SidebarMenuAnchor } from "./SidebarMenu";

/**
 * The sessions tab's tree: the pinned section, every project as a group of
 * session families (or the recent list's date sections), and the footer
 * links, or the archive view's rows. It
 * renders the flat rows of apps/web/src/workspace/sidebar/session-tree.ts in one virtualized scroll and
 * owns nothing but scroll position, viewport size, which row has focus and a
 * group being dragged (apps/web/src/workspace/sidebar/useGroupDrag.ts); every decision (what is shown,
 * what is open, what is being renamed, where a group goes) comes in through
 * props, so a row scrolled out of view loses no state.
 */

export type SessionRow = Extract<SidebarRow, { kind: "session" }>;

/**
 * A request to bring one row into view, made by the parent after a change
 * that puts it somewhere the user may not be looking (the row of a session
 * just opened, however it was opened; a moved group). Until it is handled
 * the row is kept mounted. It is handled once:
 * scrolled to when its row is in the rows, or dropped (revealStep(): its row
 * missed REVEAL_MAX_MISSES rows updates, or it is older than
 * REVEAL_EXPIRY_MS), so it never fires later, when that row shows up for
 * another reason (its group expanded minutes after). Either way the tree
 * calls onRevealHandled(id), and the parent drops the request: kept, a tree
 * mounted again (search results replace it while a query is typed) would
 * take it for a new one.
 */
export interface SessionTreeReveal {
  /** Unique: a new number for every request. */
  id: number;
  /** When it was made (Date.now()). */
  at: number;
  /** Any row's key: a session row, a group header. */
  rowKey: string;
  /**
   * "start": the row goes to the top (a group header with its rows below it);
   * "nearest": a row partly in view scrolls only as far as it takes to show
   * it whole; else centred when out of view (revealScrollTop()).
   */
  block?: "start" | "nearest";
  /**
   * Also focus the row's first control once it is on the page: when focus has
   * fallen to <body>, or when this says the element that has it may give it
   * up (it is still where the request came from). Omitted: focus stays put.
   */
  takeFocusFrom?: (active: Element) => boolean;
}

export interface SessionTreeProps {
  rows: SidebarRow[];
  layout: SidebarLayout;
  /** Shown above the footer rows when there are no session/group rows; null = none. */
  emptyLabel: string | null;
  /** Shows t("sidebar.loading") instead of rows. */
  loading: boolean;
  error: string | null;
  renamingRootId: string | null;
  /** The project whose group header is a name field (its menu's Rename…). */
  renamingProjectKey: string | null;
  confirmDeleteRootId: string | null;
  /** Row whose menu is open: kept mounted, its ⋯ shown pressed. A group row's key works too. */
  activeMenuRowKey: string | null;
  /**
   * Whether the tree is on screen. A closed sidebar's tree still renders (its rows
   * and scroll are what the next open shows), but its clock stops: no row can read
   * a relative time nobody sees, and a tick would re-render every mounted row for
   * it. Coming back ticks once, so the times are current at the first paint.
   * Defaults to true.
   */
  visible?: boolean;
  onSelectFamily(family: SessionFamily): void;
  /** The pointer rests on (`immediate` false) or presses a row: read its session ahead. */
  onPrefetchFamily(family: SessionFamily, immediate: boolean): void;
  onPrefetchCancel(): void;
  /** `all` (Alt+click): every group follows this one. */
  onToggleGroup(projectKey: string, all: boolean): void;
  onShowMoreProjects(): void;
  /** Reveal SHOW_MORE_STEP more families; key is a projectKey or PINNED_MORE_KEY. */
  onShowMore(key: string): void;
  /** Back to the base limit; key is a projectKey or PINNED_MORE_KEY. */
  onShowLess(key: string): void;
  onTogglePinned(): void;
  /** A recent list's date section header. */
  onToggleRecentSection?(section: RecentSection): void;
  onArchiveFamily(family: SessionFamily): void;
  onRestoreFamily(family: SessionFamily): void;
  onOpenRowMenu(row: SessionRow, anchor: SidebarMenuAnchor, opener: HTMLElement | null): void;
  /** The sidebar dispatches the downstream event first. */
  onRowContextMenu(row: SessionRow, event: ReactMouseEvent): void;
  /** `value` is the raw input text; the caller trims and skips unchanged titles. */
  onRenameCommit(family: SessionFamily, value: string): void;
  onRenameCancel(): void;
  /** `value` is the raw input text; the caller decides what it saves. */
  onRenameProjectCommit(project: SidebarProject, value: string): void;
  onRenameProjectCancel(): void;
  onDeleteConfirm(family: SessionFamily, event: ReactMouseEvent): void;
  onDeleteCancel(): void;
  /** A group's "+": a new session in that project at once, or the folder picker when its folder is gone (focus back to `opener` on Cancel). */
  onGroupNew(project: SidebarProject, opener: HTMLElement): void;
  onGroupMenu(project: SidebarProject, opener: HTMLElement): void;
  /** A right-click (or the context-menu key) on a group's header. */
  onGroupContextMenu(project: SidebarProject, event: ReactMouseEvent): void;
  /** An unpinned empty group's "Pin to keep": without sessions, only a pin keeps it listed. */
  onPinEmptyGroup(project: SidebarProject): void;
  /** An archive header's toggle; `all` (Alt+click): every archive group follows this one. */
  onToggleArchiveGroup?(projectKey: string, all: boolean): void;
  /** An archive header's ⋯: Restore all, Delete…. */
  onArchiveGroupMenu?(project: SidebarProject, opener: HTMLElement): void;
  onArchiveGroupContextMenu?(project: SidebarProject, event: ReactMouseEvent): void;
  onOpenOtherProject(opener: HTMLElement): void;
  onOpenArchive(): void;
  /** Scroll a row into view (and maybe focus it); see SessionTreeReveal. */
  reveal?: SessionTreeReveal | null;
  /** The reveal request with this id was scrolled to or dropped: the parent lets go of it. */
  onRevealHandled?(id: number): void;
  /** A group dropped next to another of its band. Without it no group can be dragged. */
  onMoveGroup?(projectKey: string, anchorKey: string, position: ProjectMovePosition): void;
}

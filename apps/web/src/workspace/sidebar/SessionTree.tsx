import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type ReactNode,
} from "react";
import {
  PINNED_MORE_KEY,
  getRowOffsets,
  getVisibleRowIndices,
  revealScrollTop,
  revealStep,
  type RevealMisses,
  type SidebarRow,
} from "@web/workspace/sidebar/session-tree";
import { useGroupDrag } from "@web/workspace/sidebar/useGroupDrag";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { useScrollbarVisibility } from "@/hooks/useScrollbarVisibility";
import { ChevronIcon, PinIcon } from "@pi-web-desktop/ui/SidebarIcons";
import type { SessionTreeProps } from "./tree-types";
import { SessionRowView } from "./SessionRow";
import { GroupRowView, type MoreRow, PlainRowView, ArchiveGroupRowView } from "./GroupRow";

/** Rows rendered beyond each edge of the viewport. */
const OVERSCAN_PX = 240;
/** How often relative times ("5m") move on while nothing else re-renders. */
const CLOCK_TICK_MS = 60_000;

export function SessionTree(props: SessionTreeProps): ReactNode {
  const {
    rows,
    layout,
    emptyLabel,
    loading,
    error,
    renamingRootId,
    renamingProjectKey,
    confirmDeleteRootId,
    activeMenuRowKey,
    reveal,
    visible = true,
  } = props;
  const { t } = useI18n();
  // Rows read the handlers at event time, so memoized rows need not re-render
  // when the parent passes new callbacks.
  const handlersRef = useRef(props);
  handlersRef.current = props;

  const treeRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  useScrollbarVisibility(scrollRef);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [focusedRowKey, setFocusedRowKey] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const scrollFrameRef = useRef<number | null>(null);

  const handleScroll = useCallback(() => {
    if (scrollFrameRef.current !== null) return;
    scrollFrameRef.current = requestAnimationFrame(() => {
      scrollFrameRef.current = null;
      const element = scrollRef.current;
      if (element) setScrollTop(element.scrollTop);
    });
  }, []);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    // Share the gutter width with the sidebar's scroll masks. A hidden tree
    // cannot measure its scrollbar, so leave the last visible width intact.
    const syncScrollbarWidth = () => {
      const width = `${Math.max(0, element.offsetWidth - element.clientWidth)}px`;
      element.style.setProperty("--session-tree-scrollbar", width);
      if (element.offsetWidth > 0) element.closest<HTMLElement>(".session-sidebar")?.style.setProperty("--session-tree-scrollbar", width);
    };
    syncScrollbarWidth();
    setViewportHeight(element.clientHeight);
    setScrollTop(element.scrollTop);
    if (typeof ResizeObserver === "undefined") return;
    // The gutter is reserved (scrollbar-gutter in sidebar.css), but its width
    // still changes with the pointer media query, which resizes the content box.
    const observer = new ResizeObserver(() => {
      syncScrollbarWidth();
      setViewportHeight(element.clientHeight);
      // Inside a hidden tab the height was 0; coming back, the position may
      // have changed without a scroll event.
      setScrollTop(element.scrollTop);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => {
    if (scrollFrameRef.current !== null) cancelAnimationFrame(scrollFrameRef.current);
  }, []);

  useEffect(() => {
    if (!visible) return;
    // Shown again after a while closed: the times read as they were when it was
    // last drawn, so tick once before the interval takes over.
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => window.clearInterval(timer);
  }, [visible]);

  // Focus is tracked by row key, so a focused row stays mounted while it is
  // scrolled away (an inline rename, a keyboard user on ⋯).
  const handleFocus = useCallback((event: ReactFocusEvent<HTMLDivElement>) => {
    const row = event.target instanceof Element ? event.target.closest("[data-row-key]") : null;
    setFocusedRowKey(row?.getAttribute("data-row-key") ?? null);
  }, []);
  const handleBlur = useCallback((event: ReactFocusEvent<HTMLDivElement>) => {
    // Moving within the tree: the next focus event names the new row.
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setFocusedRowKey(null);
  }, []);

  const offsets = useMemo(() => getRowOffsets(rows, layout), [rows, layout]);
  // A group header can be dragged to another place in its band (pinned
  // projects, or the others) when the band has another group.
  const canMoveGroups = Boolean(props.onMoveGroup);
  const groupsPerBand = useMemo(() => {
    const count = { pinned: 0, other: 0 };
    for (const row of rows) {
      if (row.kind === "group") count[row.project.pinned ? "pinned" : "other"]++;
    }
    return count;
  }, [rows]);
  const groupDrag = useGroupDrag({
    rows,
    offsets,
    layout,
    enabled: canMoveGroups && !loading,
    scrollRef,
    innerRef,
    treeRef,
    ghostRef,
    onMove: (projectKey, anchorKey, position) => handlersRef.current.onMoveGroup?.(projectKey, anchorKey, position),
  });
  const dragView = groupDrag.view;
  // The header holding the pointer stays mounted while auto-scroll moves it away.
  const draggedRowKey = dragView ? `group:${dragView.projectKey}` : null;
  // The last reveal request handled (scrolled to, or dropped), ignored from
  // then on, until the parent's answer to onRevealHandled arrives.
  const [handledRevealId, setHandledRevealId] = useState<number | null>(null);
  const pendingReveal = reveal && reveal.id !== handledRevealId ? reveal : null;
  const pendingRevealKey = pendingReveal?.rowKey ?? null;
  const keepMounted = useMemo(() => {
    const indices: number[] = [];
    rows.forEach((row, index) => {
      if (row.key === focusedRowKey || row.key === activeMenuRowKey || row.key === pendingRevealKey || row.key === draggedRowKey) indices.push(index);
      else if (row.kind === "session" && (row.family.root.id === renamingRootId || row.family.root.id === confirmDeleteRootId)) indices.push(index);
      else if (row.kind === "group" && row.project.key === renamingProjectKey) indices.push(index);
    });
    return indices;
  }, [rows, focusedRowKey, activeMenuRowKey, pendingRevealKey, draggedRowKey, renamingRootId, renamingProjectKey, confirmDeleteRootId]);
  const visibleIndices = useMemo(
    () => (loading ? [] : getVisibleRowIndices(offsets, scrollTop, viewportHeight, OVERSCAN_PX, keepMounted)),
    [loading, offsets, scrollTop, viewportHeight, keepMounted],
  );

  // "Show more" / "show less" change the rows under the pointer. After "show
  // less" the list can shrink by hundreds of pixels, and after a keyboard
  // "show more" the focused button moves 20 rows down: either way the more
  // row is scrolled back into view. The button a keyboard user was on may be
  // the one that disappears (the last "show more", any "show less"), or the
  // whole row may go; focus then moves to what remains of the row, else to
  // the group or pinned header. Focus waits in its own ref until a commit has
  // the target mounted, so a second rows change in between cannot drop it.
  const pendingMoreRef = useRef<{ rowKey: string; fallbackKey: string; focus: boolean; scroll: boolean } | null>(null);
  const pendingFocusRef = useRef<{
    rowKey: string;
    fallbackKey: string;
    tries: number;
    /** A reveal's rule for focus that is still on the page (see SessionTreeReveal). */
    takeFocusFrom?: (active: Element) => boolean;
  } | null>(null);
  const handleMoreAction = useCallback((row: MoreRow, action: "more" | "less", button: HTMLElement) => {
    const focus = document.activeElement === button;
    const keyboard = focus && button.matches(":focus-visible");
    const rowKey = row.key;
    if (row.kind === "projects-more") {
      pendingMoreRef.current = { rowKey, fallbackKey: "footer-open", focus, scroll: keyboard };
      handlersRef.current.onShowMoreProjects();
      return;
    }
    const key = row.kind === "pinned-more" ? PINNED_MORE_KEY : row.projectKey;
    const fallbackKey = key === PINNED_MORE_KEY ? "pinned-header" : `group:${key}`;
    pendingMoreRef.current = { rowKey, fallbackKey, focus, scroll: action === "less" || keyboard };
    if (action === "more") handlersRef.current.onShowMore(key);
    else handlersRef.current.onShowLess(key);
  }, []);
  useLayoutEffect(() => {
    const pending = pendingMoreRef.current;
    if (!pending) return;
    pendingMoreRef.current = null;
    const element = scrollRef.current;
    let index = rows.findIndex((row) => row.key === pending.rowKey);
    if (index < 0) index = rows.findIndex((row) => row.key === pending.fallbackKey);
    if (pending.scroll && element && index >= 0) {
      const next = revealScrollTop(offsets, index, element.scrollTop, element.clientHeight);
      if (next !== null) element.scrollTop = next;
      // The browser may clamp scrollTop when the list shrank: keep the window in step either way.
      setScrollTop(element.scrollTop);
    }
    if (pending.focus) pendingFocusRef.current = { rowKey: pending.rowKey, fallbackKey: pending.fallbackKey, tries: 0 };
  }, [rows, offsets]);
  // A reveal request: scrolled to once its row is in the rows (it is kept
  // mounted meanwhile, so focus can go to it in the same commit), or dropped.
  // Its age is checked on every look, so a late one is dropped even when its
  // row has just turned up, and a tree mounted after it has gone stale.
  const revealMissesRef = useRef<RevealMisses | null>(null);
  useLayoutEffect(() => {
    if (!pendingReveal) return;
    const index = rows.findIndex((row) => row.key === pendingReveal.rowKey);
    const step = revealStep(revealMissesRef.current, pendingReveal, index >= 0, Date.now());
    revealMissesRef.current = step.misses;
    if (step.action === "wait") return;
    if (step.action === "reveal") {
      const element = scrollRef.current;
      // A tree in a hidden tab has no box to scroll: it gets its saved position back when shown.
      if (element && element.getClientRects().length > 0) {
        const next = revealScrollTop(offsets, index, element.scrollTop, element.clientHeight, pendingReveal.block);
        if (next !== null) element.scrollTop = next;
        setScrollTop(element.scrollTop);
      }
      if (pendingReveal.takeFocusFrom) {
        pendingFocusRef.current = { rowKey: pendingReveal.rowKey, fallbackKey: pendingReveal.rowKey, tries: 0, takeFocusFrom: pendingReveal.takeFocusFrom };
      }
    }
    setHandledRevealId(pendingReveal.id);
    handlersRef.current.onRevealHandled?.(pendingReveal.id);
  }, [pendingReveal, rows, offsets]);
  useLayoutEffect(() => {
    const target = pendingFocusRef.current;
    if (!target) return;
    const active = document.activeElement;
    // Focus that survived (the clicked button is still there) stays put,
    // unless a reveal may take it from where it is.
    if (active && active !== document.body && document.contains(active) && !target.takeFocusFrom?.(active)) {
      pendingFocusRef.current = null;
      return;
    }
    const root = scrollRef.current;
    const rowElement = (key: string) => root?.querySelector(`[data-row-key="${CSS.escape(key)}"]`) ?? null;
    const row = rowElement(target.rowKey);
    // A saved session row's first control is its link, the others' a button.
    const button = row?.querySelector<HTMLElement>("[data-more-action=\"more\"]")
      ?? row?.querySelector<HTMLElement>("a[href], button")
      ?? rowElement(target.fallbackKey)?.querySelector<HTMLElement>("a[href], button");
    if (button) {
      button.focus({ preventScroll: true });
      pendingFocusRef.current = null;
    } else if (++target.tries > 2) {
      pendingFocusRef.current = null;
    }
  }, [visibleIndices]);

  const hasTreeRows = rows.some((row) => row.kind === "session" || row.kind === "group" || row.kind === "archive-group");
  const showEmpty = !loading && !error && emptyLabel !== null && !hasTreeRows;
  // While dragging: the group's block is dimmed in place (groups never fold
  // up under the pointer), a line marks the drop, and a faded copy of the
  // header follows the pointer as a dragged file row's does (useGroupDrag
  // places it), outside the scroll box, where it cannot make room to scroll
  // into.
  const dragSource = dragView?.source ?? null;
  const dropLineY = dragView?.drop?.lineY ?? null;
  const ghostRow = dragView?.phase === "dragging"
    ? rows.find((row): row is Extract<SidebarRow, { kind: "group" }> => row.kind === "group" && row.project.key === dragView.projectKey) ?? null
    : null;
  const ghostProject = ghostRow?.project ?? null;

  return (
    <div ref={treeRef} className={`session-tree${layout === "mobile" ? " is-mobile" : ""}${ghostProject ? " is-group-dragging" : ""}`}>
      {loading && <div className="session-tree-message">{t("sidebar.loading")}</div>}
      {error && <div className="session-tree-message is-error">{error}</div>}
      {showEmpty && <div className="session-tree-message">{emptyLabel}</div>}
      <div
        ref={scrollRef}
        className="session-tree-scroll scrollbar-subtle"
        onScroll={handleScroll}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onPointerDownCapture={groupDrag.onPointerDownCapture}
        onClickCapture={groupDrag.onClickCapture}
      >
        {!loading && (
          <div ref={innerRef} className="session-tree-inner" style={{ height: offsets[rows.length] }}>
            {visibleIndices.map((index) => {
              const row = rows[index];
              if (row.kind === "spacer") return null;
              const top = offsets[index];
              const height = offsets[index + 1] - top;
              const menuOpen = row.key === activeMenuRowKey;
              if (row.kind === "session") {
                return (
                  <SessionRowView
                    key={row.key}
                    row={row}
                    layout={layout}
                    top={top}
                    height={height}
                    now={now}
                    renaming={row.family.root.id === renamingRootId}
                    confirming={row.family.root.id === confirmDeleteRootId}
                    menuOpen={menuOpen}
                    handlers={handlersRef}
                  />
                );
              }
              if (row.kind === "archive-group") {
                return <ArchiveGroupRowView key={row.key} row={row} top={top} height={height} menuOpen={menuOpen} handlers={handlersRef} />;
              }
              if (row.kind === "group") {
                const renaming = row.project.key === renamingProjectKey;
                return (
                  <GroupRowView
                    key={row.key}
                    row={row}
                    top={top}
                    height={height}
                    menuOpen={menuOpen}
                    renaming={renaming}
                    // A header that is a name field is no handle to drag.
                    canDrag={canMoveGroups && !renaming && groupsPerBand[row.project.pinned ? "pinned" : "other"] > 1}
                    dragPhase={dragView?.projectKey === row.project.key ? dragView.phase : null}
                    drag={groupDrag.handlers}
                    handlers={handlersRef}
                  />
                );
              }
              return <PlainRowView key={row.key} row={row} top={top} height={height} handlers={handlersRef} onMoreAction={handleMoreAction} />;
            })}
            {dragSource && (
              <div
                className="session-tree-drag-source"
                aria-hidden="true"
                style={{ top: dragSource.top, height: dragSource.bottom - dragSource.top }}
              />
            )}
            {dropLineY !== null && <div className="session-tree-drop-line" aria-hidden="true" style={{ top: dropLineY }} />}
          </div>
        )}
      </div>
      {ghostRow && ghostProject && (
        <div ref={ghostRef} className="session-tree-row session-tree-group session-tree-drag-ghost" aria-hidden="true">
          <span className="session-tree-group-toggle">
            <ChevronIcon size={12} strokeWidth={3} className={`session-tree-chevron${ghostRow.expanded ? " is-open" : ""}`} />
            <span className="session-tree-group-name">{ghostProject.name}</span>
            {ghostProject.pinned && <PinIcon size={10} className="session-tree-group-pin" />}
          </span>
        </div>
      )}
    </div>
  );
}

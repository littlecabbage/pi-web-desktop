import { useState, useCallback, useRef } from "react";
import { PROJECT_VISIBLE_LIMIT, type RecentSection, type SidebarListMode } from "@web/workspace/sidebar/session-tree";
import {
  loadArchiveCollapsed,
  loadGroupExpansion,
  loadListMode,
  loadPinnedCollapsed,
  loadRecentCollapsed,
} from "@web/workspace/sidebar/sidebar-prefs";
import { archiveViewState, useSidebarMotion } from "@web/workspace/sidebar/useSidebarMotion";

export function useSidebarGroupState() {

  // Project groups: explicit expand/collapse choices (saved), the groups kept
  // open for the page after they stopped being current (keepOutgoingGroupOpen;
  // never saved), how many families "show more" has revealed per group
  // (SHOW_MORE_STEP a click), the pinned section, the archive view.
  const [groupExpansion, setGroupExpansion] = useState<Readonly<Record<string, boolean>>>(() => loadGroupExpansion());
  const [keptOpenGroups, setKeptOpenGroups] = useState<ReadonlySet<string>>(() => new Set());
  const [projectLimit, setProjectLimit] = useState(PROJECT_VISIBLE_LIMIT);
  const [moreShown, setMoreShown] = useState<Readonly<Record<string, number>>>({});
  const [pinnedCollapsed, setPinnedCollapsed] = useState(() => loadPinnedCollapsed());
  // The list by project (groups) or by date across projects, and the date
  // sections folded there; both per browser.
  const [listMode, setListMode] = useState<SidebarListMode>(() => loadListMode());
  const [recentCollapsed, setRecentCollapsed] = useState<readonly RecentSection[]>(() => loadRecentCollapsed());
  // The archive view's folded projects, per browser (apps/web/src/workspace/sidebar/sidebar-prefs.ts).
  const [archiveCollapsed, setArchiveCollapsed] = useState<readonly string[]>(() => loadArchiveCollapsed());
  const [archiveView, setArchiveViewState] = useState(false);
  // Only a change to the archive view starts an animation.
  const { phase: archivePhase, start: startArchiveMotion, end: endArchiveMotion } = useSidebarMotion();
  const archiveViewRef = useRef(archiveView);
  archiveViewRef.current = archiveView;
  const setArchiveView = useCallback((open: boolean) => {
    if (open !== archiveViewRef.current) startArchiveMotion(open ? "in" : "out");
    setArchiveViewState(open);
  }, [startArchiveMotion]);
  const archiveMotion = archiveViewState(archiveView, archivePhase);

  return {
    groupExpansion, keptOpenGroups, setKeptOpenGroups, projectLimit, moreShown, pinnedCollapsed, listMode,
    recentCollapsed, archiveCollapsed, archiveMotion, setGroupExpansion, setProjectLimit, setMoreShown,
    setArchiveCollapsed, archiveView, setArchiveView, setPinnedCollapsed, setRecentCollapsed, setListMode,
    endArchiveMotion,
  };
}

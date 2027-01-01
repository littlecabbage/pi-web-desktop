import { useEffect, useLayoutEffect, useState, useMemo, useRef } from "react";
import { listSessionFamilies } from "@pi-web-desktop/contracts/session-family";
import { useWorkspaceCatalog } from "./use-workspace-catalog";
import { getProjectActivity, getRecentProjects } from "@web/workspace/projects/project-groups";
import { workspaceKeyOf } from "@web/storage/workspace-memory";
import {
  buildArchiveRows,
  buildSessionTree,
  effectiveGroupExpansion,
  familyIds,
  isFamilyArchived,
  keepOutgoingGroupOpen,
  nextProjectKeysToRecord,
  startOfLocalDay,
  type RecentListInput,
} from "@web/workspace/sidebar/session-tree";
import { mergeProjectChoices, newSessionContextKey, withProjectAlias, type NewSessionContext } from "@web/workspace/projects/new-session-context";
import { MAX_PROJECT_ORDER_KEYS, MAX_SESSION_UI_IDS_PER_REQUEST } from "@pi-web-desktop/contracts/session-ui-state";
import type { Props } from "./sidebar-types";
import type { useProjectPicker } from "./useProjectPicker";
import type { useSidebarGroupState } from "./useSidebarGroupState";
import type { useSidebarCatalog } from "./useSidebarCatalog";
import type { useProjectNavigation } from "./useProjectNavigation";

/**
 * The start of the viewer's local day (apps/web/src/workspace/sidebar/session-tree.ts
 * startOfLocalDay()), moved on just after local midnight, and again when the
 * page is shown: a sleeping laptop's timer may fire late or not at all.
 */
function useLocalDayStart(): number {
  const [day, setDay] = useState(() => startOfLocalDay(Date.now()));
  useEffect(() => {
    let timer: number | undefined;
    const update = () => {
      const now = Date.now();
      const start = startOfLocalDay(now);
      setDay(start);
      const tomorrow = new Date(start);
      tomorrow.setDate(tomorrow.getDate() + 1);
      window.clearTimeout(timer);
      timer = window.setTimeout(update, tomorrow.getTime() - now + 1000);
    };
    update();
    const onVisible = () => { if (document.visibilityState === "visible") update(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return day;
}

export function useProjectTree({ props, projectPicker, groupState, catalog, projectNavigation }: {
  props: Props;
  projectPicker: ReturnType<typeof useProjectPicker>;
  groupState: ReturnType<typeof useSidebarGroupState>;
  catalog: ReturnType<typeof useSidebarCatalog>;
  projectNavigation: ReturnType<typeof useProjectNavigation>;
}) {
  const { selectedSessionId, onNewSessionContextChange, onWorkspaceCatalog } = props;
  const { t, selectedCwd, worktreeState, worktreeLoadingCwd, nonGitCwdsRef, currentWorktreePath } = projectPicker;
  const {
    groupExpansion, keptOpenGroups, setKeptOpenGroups, projectLimit, moreShown, pinnedCollapsed, listMode,
    recentCollapsed, archiveCollapsed, archiveMotion,
  } = groupState;
  const {
    uiState, uiStateLoaded, uiStateSynced, applyUiStateRequest, allSessions, loading, sessionDetailsLoaded,
    error, runningSessionIds, awaitingInputSessionIds, loadSessions, unreadSessionIds,
  } = catalog;
  const { selectedProject } = projectNavigation;

  const recentProjects = useMemo(() => getRecentProjects(allSessions), [allSessions]);

  const sessionFamilies = useMemo(() => listSessionFamilies(allSessions), [allSessions]);
  useWorkspaceCatalog(onWorkspaceCatalog, {
    families: sessionFamilies, runningIds: runningSessionIds, detailsReady: sessionDetailsLoaded,
    uiState: uiStateSynced ? uiState : null, failed: Boolean(error) || (uiStateLoaded && !uiStateSynced),
  }, loadSessions);
  const familyByRootId = useMemo(
    () => new Map(sessionFamilies.map((family) => [family.root.id, family])),
    [sessionFamilies],
  );

  // Every session id of an archived family (search tags them), and how many
  // families each project has in the archive.
  const archiveIndex = useMemo(() => {
    const ids = new Set<string>();
    const countByProject = new Map<string, number>();
    for (const family of sessionFamilies) {
      if (!isFamilyArchived(family, uiState, runningSessionIds)) continue;
      for (const id of familyIds(family)) ids.add(id);
      const key = workspaceKeyOf(family.root);
      countByProject.set(key, (countByProject.get(key) ?? 0) + 1);
    }
    return { ids, countByProject };
  }, [sessionFamilies, uiState, runningSessionIds]);

  // Per-project activity counts (running / unread) for the files tab's project menu.
  // Uses the same stable server key as the project list and filtering. An
  // archived family is out of sight, so it does not count as activity.
  const projectActivity = useMemo(
    () => getProjectActivity(
      archiveIndex.ids.size === 0 ? allSessions : allSessions.filter((session) => !archiveIndex.ids.has(session.id)),
      runningSessionIds,
      unreadSessionIds,
    ),
    [allSessions, archiveIndex, runningSessionIds, unreadSessionIds],
  );

  const showWorktreeSwitcher = Boolean(
    worktreeState?.isGit
    && worktreeState.isTopLevel
    && selectedCwd
    && selectedProject?.key === worktreeState.projectKey
  );
  // A subdirectory of a git checkout keeps a disabled box saying why it has
  // no worktrees (its root has them). A folder outside any repository has
  // no worktree box at all: the project box takes the whole row.
  const worktreeGuide = selectedCwd
    && worktreeState?.isGit
    && selectedProject?.key === worktreeState.projectKey
    && !showWorktreeSwitcher
    ? {
        label: t("sidebar.openRepoRoot"),
        title: t("sidebar.openRepoRootTitle"),
      }
    : null;
  const worktreeLoading = Boolean(selectedCwd && worktreeLoadingCwd === selectedCwd);
  const inactiveWorktreeSelector = worktreeGuide
    ?? (worktreeLoading && !showWorktreeSwitcher && !(selectedCwd && nonGitCwdsRef.current?.has(selectedCwd))
      ? {
           label: t("sidebar.worktrees"),
           title: t("sidebar.checkingWorktrees"),
        }
      : null);

  // The tree of every project. Its group for the current project exists even
  // without sessions (a fresh custom path, a new worktree).
  const currentProjectKey = selectedProject?.key ?? null;
  const currentProjectRoot = selectedProject?.root ?? null;
  const currentProject = useMemo(
    () => (currentProjectKey && currentProjectRoot ? { key: currentProjectKey, root: currentProjectRoot } : null),
    [currentProjectKey, currentProjectRoot],
  );
  // What the tree shows and every toggle reads: the saved choices over the
  // groups kept open for the page. Writes go to the saved choices alone
  // (saveGroupChoices).
  const shownGroupExpansion = useMemo(
    () => effectiveGroupExpansion(groupExpansion, keptOpenGroups),
    [groupExpansion, keptOpenGroups],
  );
  // The recent list: the viewer's day and the folded date sections.
  const today = useLocalDayStart();
  const recentList = useMemo<RecentListInput>(
    () => ({ today, collapsed: new Set(recentCollapsed) }),
    [today, recentCollapsed],
  );
  const model = useMemo(() => buildSessionTree({
    sessions: allSessions,
    uiState,
    runningIds: runningSessionIds,
    awaitingIds: awaitingInputSessionIds,
    unreadIds: unreadSessionIds,
    selectedSessionId,
    currentProject,
    groupExpansion: shownGroupExpansion,
    projectLimit,
    moreShown,
    pinnedCollapsed,
    listMode,
    recent: recentList,
  }), [allSessions, uiState, runningSessionIds, awaitingInputSessionIds, unreadSessionIds, selectedSessionId, currentProject, shownGroupExpansion, projectLimit, moreShown, pinnedCollapsed, listMode, recentList]);
  // Built while the archive view is rendered, its way out included: it
  // leaves as it was, not empty.
  const archiveMounted = archiveMotion.archiveMounted;
  const archiveCollapsedSet = useMemo(() => new Set(archiveCollapsed), [archiveCollapsed]);
  const archiveRows = useMemo(() => (archiveMounted ? buildArchiveRows({
    sessions: allSessions,
    uiState,
    runningIds: runningSessionIds,
    awaitingIds: awaitingInputSessionIds,
    unreadIds: unreadSessionIds,
    selectedSessionId,
    currentProject,
    collapsed: archiveCollapsedSet,
  }) : []), [archiveMounted, allSessions, uiState, runningSessionIds, awaitingInputSessionIds, unreadSessionIds, selectedSessionId, currentProject, archiveCollapsedSet]);
  // The archive's projects, top to bottom, folded or not.
  const archiveGroups = useMemo(
    () => archiveRows.flatMap((row) => (row.kind === "archive-group" ? [row] : [])),
    [archiveRows],
  );
  const projectByKey = useMemo(
    () => new Map(model.projects.map((project) => [project.key, project])),
    [model.projects],
  );

  // The project order is saved as projects turn up: a project without a place
  // renders at the top of its band, and saving it puts it at the top of the
  // list, so nothing moves on screen; from then on only a drag or Move up/down
  // moves it. The first save (an empty order) records the activity order the
  // user sees. It waits for real server state (a failed GET leaves the local
  // state empty: archived projects would count as live) and for the session
  // details (the summary rows' times are file mtimes). When more keys wait
  // than one request holds, the bottom ones go first
  // (nextProjectKeysToRecord): a batch never lands below keys still unsaved.
  // Each key is sent once per page: a refused save is not retried in a loop,
  // and keys that do not fit a full list are not sent again and again. A
  // background save fails quietly (the raw apply, no toast).
  const recordedOrderKeysRef = useRef(new Set<string>());
  const projectKeysToRecord = model.projectKeysToRecord;
  const storedOrderLength = uiState.projectOrder?.length ?? 0;
  useEffect(() => {
    if (loading || !uiStateSynced || !sessionDetailsLoaded) return;
    if (storedOrderLength >= MAX_PROJECT_ORDER_KEYS) return;
    const recorded = recordedOrderKeysRef.current;
    const keys = nextProjectKeysToRecord(projectKeysToRecord, recorded, MAX_SESSION_UI_IDS_PER_REQUEST);
    if (keys.length === 0) return;
    for (const key of keys) recorded.add(key);
    void applyUiStateRequest({ action: "add-projects", keys });
  }, [applyUiStateRequest, loading, projectKeysToRecord, sessionDetailsLoaded, storedOrderLength, uiStateSynced]);

  // Every project in the groups' order, then those with sessions but no
  // group (all of them archived, or pinned while the project is not): the
  // project menus of the files tab and of the bar above a fresh composer,
  // with the names the user gave them.
  const projectNames = uiState.projectNames;
  const projectChoiceList = useMemo(
    () => mergeProjectChoices(model.projects, recentProjects, projectNames),
    [model.projects, recentProjects, projectNames],
  );

  // What both pickers show for this cwd: the project, its worktrees where the
  // files tab offers them (the top of a git checkout), every project. The
  // tree is rebuilt on every refresh and running poll; the bar above a fresh
  // composer hears of it only when something it shows changed.
  const newSessionContext = useMemo<NewSessionContext | null>(() => {
    if (!selectedCwd || !selectedProject) return null;
    const listed = showWorktreeSwitcher && worktreeState !== null;
    return {
      cwd: selectedCwd,
      project: withProjectAlias(selectedProject, projectNames),
      worktrees: listed ? worktreeState.worktrees.map(({ path, branch, isMain }) => ({ path, branch, isMain })) : null,
      currentWorktreePath: listed ? currentWorktreePath : null,
      projects: projectChoiceList,
    };
  }, [selectedCwd, selectedProject, showWorktreeSwitcher, worktreeState, currentWorktreePath, projectChoiceList, projectNames]);
  const newSessionContextRef = useRef(newSessionContext);
  newSessionContextRef.current = newSessionContext;
  const newSessionContextSignature = newSessionContextKey(newSessionContext);
  useEffect(() => {
    onNewSessionContextChange?.(newSessionContextRef.current);
  }, [newSessionContextSignature, onNewSessionContextChange]);

  // Picking a session in another group makes its project current. The group
  // that was current keeps its look instead of folding up under the pointer
  // (keepOutgoingGroupOpen), before the browser paints the change. For the
  // page only: saved, every project visited would come back open after a reload.
  const previousCurrentProjectKeyRef = useRef(currentProjectKey);
  useLayoutEffect(() => {
    const previous = previousCurrentProjectKeyRef.current;
    previousCurrentProjectKeyRef.current = currentProjectKey;
    if (previous === null || previous === currentProjectKey) return;
    const outgoing = projectByKey.get(previous);
    setKeptOpenGroups((kept) => keepOutgoingGroupOpen(kept, groupExpansion, outgoing));
  }, [currentProjectKey, groupExpansion, projectByKey, setKeptOpenGroups]);

  return {
    model, projectByKey, shownGroupExpansion, recentList, familyByRootId, archiveGroups, archiveRows,
    archiveIndex, projectActivity, inactiveWorktreeSelector, projectNames, projectChoiceList,
    newSessionContext,
  };
}

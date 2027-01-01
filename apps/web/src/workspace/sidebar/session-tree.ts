import {
  type SidebarListMode,
  type RecentSection,
  RECENT_SECTIONS,
  PROJECT_VISIBLE_LIMIT,
  GROUP_VISIBLE_LIMIT,
  PINNED_VISIBLE_LIMIT,
  SHOW_MORE_STEP,
  PINNED_MORE_KEY,
  type SidebarProject,
  type SidebarFamilyStatus,
  type SessionRowContext,
  type SidebarRow,
} from "./row-layout.ts";
/**
 * Flat row model of the sidebar's session tree.
 *
 * Every project is a collapsible group of session families; pinned families
 * move to one global section above the groups, archived families leave the
 * tree for the archive view. The component renders `rows` with a virtualizer
 * over per-kind heights (`getRowOffsets` + `getVisibleRowIndices`), so every
 * decision about what is shown lives here, pure and testable.
 *
 * Pin and archive flags are keyed by the family ROOT session id. An archived
 * family returns on its own when the root session gets a newer message
 * (`root.modified`, not `latestModified`: subagent activity alone does not
 * bring it back) or while any member is running.
 *
 * Groups keep the stored project order (`projectOrder`): activity never moves
 * a project that has a place in it. Pinned projects come first, then the
 * rest; in each band the projects without a place come first.
 *
 * The recent list (`listMode: "recent"`) shows the same pinned section, then
 * every project's other families in one list, newest first, under date
 * sections, the running families on top (recentSectionOf(), pushRecentRows()).
 */

import { getSessionFamily, listSessionFamilies, type SessionFamily } from "@pi-web-desktop/contracts/session-family";
import { storedProjectName, type SessionUiState } from "@pi-web-desktop/contracts/session-ui-state";
import type { SessionInfo } from "@pi-web-desktop/contracts/sessions";
import { anyMemberIn, familyEntry, finiteNumber, isFamilyArchived, isFamilyPinned, projectNameOf, workspaceKeyOf } from "@pi-web-desktop/contracts/workspace";
export { isFamilyArchived, isFamilyPinned, projectNameOf } from "@pi-web-desktop/contracts/workspace";

export * from "./row-layout.ts";

interface SessionTreeInput {
  /** The full catalog (allSessions), subagents included. */
  sessions: readonly SessionInfo[];
  uiState: SessionUiState;
  runningIds: ReadonlySet<string>;
  /** Members parked on an extension's blocking dialog, a subset of runningIds (/api/agent/running). */
  awaitingIds?: ReadonlySet<string>;
  unreadIds: ReadonlySet<string>;
  selectedSessionId: string | null;
  /** projectFor(selectedCwd); shown as a group even without sessions. */
  currentProject: { key: string; root: string } | null;
  /**
   * Explicit user choices (from prefs) over the groups kept open for the
   * page (effectiveGroupExpansion); see isGroupExpanded.
   */
  groupExpansion: Readonly<Record<string, boolean>>;
  /** Visible project groups, independent of the window of families inside each group. */
  projectLimit?: number;
  /** Families revealed beyond the base limit by "show more", per projectKey or PINNED_MORE_KEY. */
  moreShown: Readonly<Record<string, number>>;
  pinnedCollapsed: boolean;
  /** "projects" when omitted. */
  listMode?: SidebarListMode;
  /** The recent list's inputs: see RecentListInput. */
  recent?: RecentListInput;
}

/**
 * What the recent list needs besides the catalog and the flags. `today` is
 * the start of the viewer's local day (startOfLocalDay()), so the sections
 * follow the viewer's calendar.
 */
export interface RecentListInput {
  today: number;
  /** Sections folded to their header. */
  collapsed: ReadonlySet<RecentSection>;
}

interface SessionTreeModel {
  rows: SidebarRow[];
  /** All projects in group order, including the ones beyond the current page. */
  projects: SidebarProject[];
  /** Archived families across all projects. */
  archivedCount: number;
  /**
   * Shown projects without a place in `projectOrder`, per band, top to
   * bottom: a move saves its band's ones first, so it lands where it was seen.
   */
  unorderedKeysByBand: { pinned: string[]; other: string[] };
  /**
   * Of those, the ones the sidebar saves on its own, top to bottom: pinned
   * projects, and projects with a saved (not transient) live family. Not the
   * current project while it has none, nor a project of transient sessions
   * only: either may never get a file.
   */
  projectKeysToRecord: string[];
}

type FamilyFlagsInput = Pick<SessionTreeInput, "uiState" | "runningIds" | "awaitingIds" | "unreadIds" | "selectedSessionId">;

/** Time value for ordering: newest first, unparsable dates last. */
function timeOf(value: string): number {
  const time = Date.parse(value);
  return Number.isNaN(time) ? -Infinity : time;
}

/** Descending comparison that is safe for ±Infinity (a - b would give NaN). */
function compareDesc(a: number, b: number): number {
  return a === b ? 0 : a > b ? -1 : 1;
}

export function familyIds(family: SessionFamily): string[] {
  return [family.root.id, ...family.subagents.map((session) => session.id)];
}

function isMember(family: SessionFamily, sessionId: string | null): boolean {
  if (!sessionId) return false;
  return family.root.id === sessionId || family.subagents.some((session) => session.id === sessionId);
}

/** Explicit choice wins; by default the current and pinned projects are open. */
export function isGroupExpanded(project: SidebarProject, groupExpansion: Readonly<Record<string, boolean>>): boolean {
  if (Object.hasOwn(groupExpansion, project.key)) {
    const choice = groupExpansion[project.key];
    if (typeof choice === "boolean") return choice;
  }
  return project.current || project.pinned;
}

/**
 * The groups kept open for the page once `outgoing`, the project that was
 * current, no longer is (`outgoing` as the new model has it). A group open
 * only by the "current" default would fold up at once: picking a session in
 * another group would move every row below it, the clicked one included,
 * from under the pointer. It stays open for the page's life instead, never
 * as a saved choice: saved, every project ever visited would come back open
 * after a reload. Returns `keptOpen` itself when nothing changes: an explicit
 * choice in `groupExpansion` (the saved ones), a group already kept open, a
 * pinned project (open by default anyway), a project still current, or one
 * without a group any more.
 */
export function keepOutgoingGroupOpen(
  keptOpen: ReadonlySet<string>,
  groupExpansion: Readonly<Record<string, boolean>>,
  outgoing: SidebarProject | undefined,
): ReadonlySet<string> {
  if (!outgoing || outgoing.current || outgoing.pinned) return keptOpen;
  if (keptOpen.has(outgoing.key) || Object.hasOwn(groupExpansion, outgoing.key)) return keptOpen;
  return new Set(keptOpen).add(outgoing.key);
}

/**
 * What the tree shows and every toggle reads: the saved choices over the
 * groups kept open for the page (keepOutgoingGroupOpen). Returns
 * `groupExpansion` itself while none is kept open. Never saved: only
 * explicit choices are.
 */
export function effectiveGroupExpansion(
  groupExpansion: Readonly<Record<string, boolean>>,
  keptOpen: ReadonlySet<string>,
): Readonly<Record<string, boolean>> {
  if (keptOpen.size === 0) return groupExpansion;
  // fromEntries defines own properties, so no key can reach the prototype.
  return Object.fromEntries([
    ...[...keptOpen].filter((key) => !Object.hasOwn(groupExpansion, key)).map((key) => [key, true] as const),
    ...Object.entries(groupExpansion),
  ]);
}

/**
 * `keptOpen` without the groups an explicit choice now covers (`keys`; null
 * for a choice made for every group at once). Returns `keptOpen` itself
 * when none of them was in it.
 */
export function forgetKeptOpenGroups(keptOpen: ReadonlySet<string>, keys: readonly string[] | null): ReadonlySet<string> {
  if (keptOpen.size === 0) return keptOpen;
  if (keys === null) return new Set();
  if (!keys.some((key) => keptOpen.has(key))) return keptOpen;
  const next = new Set(keptOpen);
  for (const key of keys) next.delete(key);
  return next;
}

function familyStatus(family: SessionFamily, input: FamilyFlagsInput): SidebarFamilyStatus {
  return {
    running: anyMemberIn(family, input.runningIds),
    awaiting: input.awaitingIds ? anyMemberIn(family, input.awaitingIds) : false,
    unread: anyMemberIn(family, input.unreadIds),
    selected: isMember(family, input.selectedSessionId),
    transient: family.root.transient === true,
  };
}

function activityCounts(
  families: readonly SessionFamily[],
  input: Pick<SessionTreeInput, "runningIds" | "awaitingIds" | "unreadIds">,
): { running: number; awaiting: number; unread: number } {
  let running = 0;
  let awaiting = 0;
  let unread = 0;
  for (const family of families) {
    if (input.awaitingIds && anyMemberIn(family, input.awaitingIds)) awaiting++;
    else if (anyMemberIn(family, input.runningIds)) running++;
    if (anyMemberIn(family, input.unreadIds)) unread++;
  }
  return { running, awaiting, unread };
}

function familyProjectKey(family: SessionFamily): string {
  return workspaceKeyOf(family.root);
}

function familyProjectRoot(family: SessionFamily): string {
  return family.root.projectRoot ?? family.root.cwd;
}

/**
 * SidebarProject for every key that is referenced. The root path comes from
 * the newest family of that key (families arrive newest first), then from the
 * current project, then from the pinned-project entry.
 */
function createProjectResolver(
  uiState: SessionUiState,
  currentProject: { key: string; root: string } | null,
) {
  const roots = new Map<string, string>();
  const projects = new Map<string, SidebarProject>();

  return {
    noteFamily(family: SessionFamily) {
      const key = familyProjectKey(family);
      if (!roots.has(key)) roots.set(key, familyProjectRoot(family));
    },
    get(key: string): SidebarProject {
      const cached = projects.get(key);
      if (cached) return cached;
      const pinnedEntry = Object.hasOwn(uiState.projects, key) ? uiState.projects[key] : undefined;
      const current = currentProject !== null && currentProject.key === key;
      const root = roots.get(key)
        ?? (current ? currentProject.root : undefined)
        ?? pinnedEntry?.root
        ?? key;
      const customName = storedProjectName(uiState, key) ?? null;
      const project: SidebarProject = {
        key,
        root,
        name: customName ?? projectNameOf(root),
        customName,
        pinned: pinnedEntry !== undefined,
        current,
      };
      projects.set(key, project);
      return project;
    },
  };
}

function sessionRow(
  family: SessionFamily,
  context: SessionRowContext,
  project: SidebarProject,
  input: FamilyFlagsInput,
): SidebarRow {
  return {
    kind: "session",
    key: `session:${context}:${family.root.id}`,
    family,
    context,
    project,
    status: familyStatus(family, input),
  };
}

/**
 * The first `limit` families, the `shown` positions "show more" opened past
 * them, and any later family that is running, unread or selected (sorted
 * order kept). Positions, not a budget: a family that turns selected, unread
 * or running inside the window keeps its place and frees nothing, so picking
 * the last revealed row never brings in an older one below it. `revealed`
 * counts the rows only the window shows (what "show less" would fold);
 * `nextShown` is the window a "show more" click opens, decided at the click:
 * SHOW_MORE_STEP more hidden families past this one (those that show anyway
 * do not use up the click), or all that are left, and a long project never
 * mounts all of its rows at once.
 */
function visibleFamilies(
  families: readonly SessionFamily[],
  limit: number,
  shown: number,
  input: FamilyFlagsInput,
): { visible: SessionFamily[]; revealed: number; nextShown: number } {
  const flagged = families.map((family, index) => {
    if (index < limit) return false;
    const status = familyStatus(family, input);
    return status.running || status.unread || status.selected;
  });
  const end = limit + shown;
  let revealed = 0;
  const visible = families.filter((_family, index) => {
    if (index < limit || flagged[index]) return true;
    if (index < end) {
      revealed++;
      return true;
    }
    return false;
  });
  let next = Math.max(limit, Math.min(end, families.length));
  for (let hidden = 0; next < families.length && hidden < SHOW_MORE_STEP; next++) {
    if (!flagged[next]) hidden++;
  }
  return { visible, revealed, nextShown: next - limit };
}

/** Positions "show more" has opened past the base limit for `key` (0 when none or malformed). */
export function shownMoreFor(moreShown: Readonly<Record<string, number>>, key: string): number {
  if (!Object.hasOwn(moreShown, key)) return 0;
  const value = moreShown[key];
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** One "show more" click for `key`: the window its more row offers (`nextShown`). */
export function showMoreFamilies(moreShown: Readonly<Record<string, number>>, key: string, nextShown: number): Record<string, number> {
  return { ...moreShown, [key]: Math.max(shownMoreFor(moreShown, key), Math.floor(nextShown)) };
}

/**
 * `moreShown` without the windows of the groups an explicit choice folds
 * (`keys`, the groups it covers; null: every group in `choices`): a group
 * opened again shows its first rows only, not the window it had. Returns
 * `moreShown` itself when none of them had one.
 */
export function forgetShownMoreOfFolded(
  moreShown: Readonly<Record<string, number>>,
  choices: Readonly<Record<string, boolean>>,
  keys: readonly string[] | null,
): Record<string, number> {
  const folded = (keys ?? Object.keys(choices)).filter((key) => choices[key] === false && Object.hasOwn(moreShown, key));
  if (folded.length === 0) return moreShown as Record<string, number>;
  const next = { ...moreShown };
  for (const key of folded) delete next[key];
  return next;
}

/** "Show less": back to the base limit for `key`. */
export function showLessFamilies(moreShown: Readonly<Record<string, number>>, key: string): Record<string, number> {
  if (!Object.hasOwn(moreShown, key)) return moreShown as Record<string, number>;
  const next = { ...moreShown };
  delete next[key];
  return next;
}

/** Local midnight of the day `time` falls on, in the viewer's time zone. */
export function startOfLocalDay(time: number): number {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Local midnight `days` calendar days before `dayStart` (a DST day is not 24 hours). */
function localDaysBefore(dayStart: number, days: number): number {
  const date = new Date(dayStart);
  date.setDate(date.getDate() - days);
  return date.getTime();
}

/**
 * A family's date section in the recent list: a running family is today's,
 * it is active now; an idle one goes by its activity (`latestModified`, the
 * time its row shows) against the viewer's local days: today, yesterday, the
 * 7 days before today (yesterday apart), or earlier. An unparsable time is
 * earlier.
 */
export function recentSectionOf(family: SessionFamily, runningIds: ReadonlySet<string>, today: number): RecentSection {
  if (anyMemberIn(family, runningIds)) return "today";
  const time = timeOf(family.latestModified);
  if (time >= today) return "today";
  if (time >= localDaysBefore(today, 1)) return "yesterday";
  if (time >= localDaysBefore(today, 7)) return "week";
  return "earlier";
}

/**
 * The "show more" row: how many families are still hidden, and whether
 * "show less" would fold anything back (only rows "show more" revealed; the
 * running, unread or selected ones stay). Null when neither applies.
 */
function moreRowState(total: number, visible: number, revealed: number): { hidden: number; canShowLess: boolean } | null {
  const hidden = total - visible;
  const canShowLess = revealed > 0;
  return hidden > 0 || canShowLess ? { hidden, canShowLess } : null;
}

export function buildSessionTree(input: SessionTreeInput): SessionTreeModel {
  const { uiState, runningIds, currentProject } = input;
  const families = listSessionFamilies(input.sessions);
  const resolver = createProjectResolver(uiState, currentProject);

  let archivedCount = 0;
  let selectedProjectKey: string | undefined;
  const pinnedFamilies: SessionFamily[] = [];
  // Live families outside the pinned section, newest first: the recent list's.
  const otherFamilies: SessionFamily[] = [];
  // Insertion order follows family activity (newest first).
  const projectFamilies = new Map<string, SessionFamily[]>();
  const projectActivity = new Map<string, number>();
  // Projects with a live family that has a file (pinned families included).
  const savedKeys = new Set<string>();

  for (const family of families) {
    if (isFamilyArchived(family, uiState, runningIds)) {
      archivedCount++;
      continue;
    }
    resolver.noteFamily(family);
    const key = familyProjectKey(family);
    const activity = timeOf(family.latestModified);
    projectActivity.set(key, Math.max(projectActivity.get(key) ?? -Infinity, activity));
    if (!family.root.transient) savedKeys.add(key);
    if (isFamilyPinned(family, uiState, runningIds)) {
      pinnedFamilies.push(family);
      continue;
    }
    if (isMember(family, input.selectedSessionId)) selectedProjectKey = key;
    otherFamilies.push(family);
    const list = projectFamilies.get(key);
    if (list) list.push(family);
    else projectFamilies.set(key, [family]);
  }

  // A spacer keeps the first section's header off the toolbar's line (#1338).
  const rows: SidebarRow[] = [{ kind: "spacer", key: "top-spacer" }];

  // Pinned section: newest pin first; ties keep family activity order.
  if (pinnedFamilies.length > 0) {
    const pinnedAt = (family: SessionFamily) => finiteNumber(familyEntry(uiState, family.root.id)?.pinnedAt) ?? 0;
    const sorted = pinnedFamilies
      .map((family, index) => ({ family, index }))
      .sort((a, b) => compareDesc(pinnedAt(a.family), pinnedAt(b.family)) || a.index - b.index)
      .map(({ family }) => family);
    const { running, awaiting, unread } = activityCounts(sorted, input);
    rows.push({ kind: "pinned-header", key: "pinned-header", count: sorted.length, collapsed: input.pinnedCollapsed, running, awaiting, unread });
    if (!input.pinnedCollapsed) {
      const { visible, revealed, nextShown } = visibleFamilies(sorted, PINNED_VISIBLE_LIMIT, shownMoreFor(input.moreShown, PINNED_MORE_KEY), input);
      for (const family of visible) {
        rows.push(sessionRow(family, "pinned", resolver.get(familyProjectKey(family)), input));
      }
      const more = moreRowState(sorted.length, visible.length, revealed);
      if (more) rows.push({ kind: "pinned-more", key: "pinned-more", ...more, nextShown });
    }
    rows.push({ kind: "spacer", key: "pinned-spacer" });
  }

  // Projects: live non-pinned families, the current project, pinned projects.
  const projectKeys: string[] = [...projectFamilies.keys()];
  const seen = new Set(projectKeys);
  const addKey = (key: string) => {
    if (seen.has(key)) return;
    seen.add(key);
    projectKeys.push(key);
  };
  if (currentProject) addKey(currentProject.key);
  for (const key of Object.keys(uiState.projects)) addKey(key);

  const projects = projectKeys.map((key) => resolver.get(key));
  // A Map: a stored key such as "constructor" must not find a prototype member.
  const rank = new Map<string, number>();
  (uiState.projectOrder ?? []).forEach((key, index) => {
    if (!rank.has(key)) rank.set(key, index);
  });
  const recordable = (project: SidebarProject) => project.pinned || savedKeys.has(project.key);
  // Projects without a place come first, in the fallback order, the ones that
  // are not saved on their own (transient only, the empty current project)
  // before the others: saving those then changes nothing on screen.
  type Indexed = { project: SidebarProject; index: number };
  const orderBand = (band: Indexed[], fallback: (a: Indexed, b: Indexed) => number): SidebarProject[] => [
    ...band
      .filter(({ project }) => !rank.has(project.key))
      .sort((a, b) => Number(recordable(a.project)) - Number(recordable(b.project)) || fallback(a, b)),
    ...band
      .filter(({ project }) => rank.has(project.key))
      .sort((a, b) => (rank.get(a.project.key) ?? 0) - (rank.get(b.project.key) ?? 0)),
  ].map(({ project }) => project);
  const activityOf = (project: SidebarProject) => projectActivity.get(project.key)
    ?? (project.current ? Infinity : -Infinity);
  const projectPinnedAt = (project: SidebarProject) => finiteNumber(uiState.projects[project.key]?.pinnedAt) ?? 0;
  const indexed = projects.map((project, index) => ({ project, index }));
  const pinnedProjects = orderBand(
    indexed.filter(({ project }) => project.pinned),
    (a, b) => compareDesc(projectPinnedAt(b.project), projectPinnedAt(a.project)) || a.index - b.index,
  );
  const otherProjects = orderBand(
    indexed.filter(({ project }) => !project.pinned),
    (a, b) => compareDesc(activityOf(a.project), activityOf(b.project)) || a.index - b.index,
  );
  const orderedProjects = [...pinnedProjects, ...otherProjects];
  const unorderedKeys = (band: SidebarProject[]) => band.filter((project) => !rank.has(project.key)).map((project) => project.key);
  const unorderedKeysByBand = { pinned: unorderedKeys(pinnedProjects), other: unorderedKeys(otherProjects) };
  const projectKeysToRecord = orderedProjects
    .filter((project) => !rank.has(project.key) && recordable(project))
    .map((project) => project.key);

  if (input.listMode === "recent" && input.recent) {
    const shown = pushRecentRows(rows, otherFamilies, input, input.recent, (family) => resolver.get(familyProjectKey(family)));
    if (shown) rows.push({ kind: "spacer", key: "footer-spacer" });
    rows.push({ kind: "footer-open", key: "footer-open" });
    if (archivedCount > 0) rows.push({ kind: "footer-archived", key: "footer-archived", count: archivedCount });
    return { rows, projects: orderedProjects, archivedCount, unorderedKeysByBand, projectKeysToRecord };
  }

  // Page only the rendered groups. Search, ordering and the project picker
  // still use the complete catalog. Reserve the last slot for a selection
  // outside the page, keeping its position in the saved order unchanged.
  const visibleProjects = orderedProjects.slice(0, input.projectLimit ?? PROJECT_VISIBLE_LIMIT);
  const activeKey = selectedProjectKey ?? currentProject?.key;
  if (activeKey && visibleProjects.length && !visibleProjects.some((project) => project.key === activeKey)) {
    const active = orderedProjects.find((project) => project.key === activeKey);
    if (active) visibleProjects[visibleProjects.length - 1] = active;
  }

  for (const [index, project] of visibleProjects.entries()) {
    // A gap between two groups, open or folded (#1338): headers right on the
    // rows above them read as one list.
    if (index > 0) rows.push({ kind: "spacer", key: `group-spacer:${project.key}` });
    const groupFamilies = projectFamilies.get(project.key) ?? [];
    const expanded = isGroupExpanded(project, input.groupExpansion);
    const { running, awaiting, unread } = activityCounts(groupFamilies, input);
    rows.push({ kind: "group", key: `group:${project.key}`, project, expanded, running, awaiting, unread });

    if (expanded) {
      if (groupFamilies.length === 0) {
        rows.push({ kind: "group-empty", key: `empty:${project.key}`, project });
      } else {
        const { visible, revealed, nextShown } = visibleFamilies(groupFamilies, GROUP_VISIBLE_LIMIT, shownMoreFor(input.moreShown, project.key), input);
        for (const family of visible) rows.push(sessionRow(family, "group", project, input));
        const more = moreRowState(groupFamilies.length, visible.length, revealed);
        if (more) rows.push({ kind: "group-more", key: `more:${project.key}`, projectKey: project.key, ...more, nextShown });
      }
    }
  }

  const hidden = orderedProjects.length - visibleProjects.length;
  if (hidden > 0) rows.push({ kind: "projects-more", key: "projects-more", hidden });

  // One spacer parts the groups from the footer, as one parts the pinned
  // section from them.
  if (orderedProjects.length > 0) rows.push({ kind: "spacer", key: "footer-spacer" });
  rows.push({ kind: "footer-open", key: "footer-open" });
  if (archivedCount > 0) rows.push({ kind: "footer-archived", key: "footer-archived", count: archivedCount });

  return { rows, projects: orderedProjects, archivedCount, unorderedKeysByBand, projectKeysToRecord };
}

/**
 * The recent list's rows: `families` (live, not pinned, newest first), the
 * running ones on top, under one header per date section that has any (all
 * of them Today's, recentSectionOf()), a spacer
 * between two sections. A folded section keeps its header, with the counts
 * its dots show. Every family shows: the rows are virtualized, and a date
 * section has no "show more". Returns whether any section was added.
 *
 * Running families go by creation time (newest first), never by activity:
 * their new messages never move them, and two runs never trade places under
 * the pointer. The others go by activity, then creation time. A family moves
 * to the top once when its run starts, and once when it ends, to the top of
 * the idle ones: its last message is then the newest. That needs the list
 * that has that message with the running set that has the run's end, which
 * the sidebar applies in one render (its running poll).
 */
function pushRecentRows(
  rows: SidebarRow[],
  families: readonly SessionFamily[],
  input: SessionTreeInput,
  recent: RecentListInput,
  projectOf: (family: SessionFamily) => SidebarProject,
): boolean {
  const sorted = families
    .map((family, index) => ({
      family,
      index,
      running: anyMemberIn(family, input.runningIds),
      activity: timeOf(family.latestModified),
      created: timeOf(family.root.created),
    }))
    .sort((a, b) => Number(b.running) - Number(a.running)
      || (a.running ? 0 : compareDesc(a.activity, b.activity))
      || compareDesc(a.created, b.created)
      || a.index - b.index);
  const bySection = new Map<RecentSection, SessionFamily[]>();
  for (const { family } of sorted) {
    const section = recentSectionOf(family, input.runningIds, recent.today);
    const list = bySection.get(section);
    if (list) list.push(family);
    else bySection.set(section, [family]);
  }
  let shown = false;
  for (const section of RECENT_SECTIONS) {
    const sectionFamilies = bySection.get(section);
    if (!sectionFamilies) continue;
    if (shown) rows.push({ kind: "spacer", key: `recent-spacer:${section}` });
    shown = true;
    const collapsed = recent.collapsed.has(section);
    rows.push({ kind: "recent-header", key: `recent:${section}`, section, count: sectionFamilies.length, collapsed, ...activityCounts(sectionFamilies, input) });
    if (collapsed) continue;
    for (const family of sectionFamilies) rows.push(sessionRow(family, "recent", projectOf(family), input));
  }
  return shown;
}

/**
 * The next `projectKeysToRecord` the sidebar saves on its own, at most `limit`,
 * taken from the bottom up. Saved keys go in front of the list and render right
 * below the unsaved ones, so each batch lands where it already shows and the
 * unsaved keys above it stay above it. A key sent before but still unsaved
 * (refused, or no room left) ends the batch: a key saved above it would drop
 * below it.
 */
export function nextProjectKeysToRecord(toRecord: readonly string[], sent: ReadonlySet<string>, limit: number): string[] {
  let first = toRecord.length;
  while (first > 0 && toRecord.length - first < limit && !sent.has(toRecord[first - 1])) first--;
  return toRecord.slice(first);
}

/**
 * The archive view: archived families of every project, grouped by project.
 * Groups by their newest archivedAt (desc), families by archivedAt (desc).
 * A group is open unless its project key is in `collapsed` (the browser's
 * own choice, apps/web/src/workspace/sidebar/sidebar-prefs.ts); folded, only its header shows.
 */
export function buildArchiveRows(
  input: Pick<SessionTreeInput, "sessions" | "uiState" | "runningIds" | "awaitingIds" | "unreadIds" | "selectedSessionId" | "currentProject">
    & { collapsed?: ReadonlySet<string> },
): SidebarRow[] {
  const { uiState, runningIds } = input;
  const flags: FamilyFlagsInput = input;
  const resolver = createProjectResolver(uiState, input.currentProject);
  const groups = new Map<string, { newest: number; families: { family: SessionFamily; archivedAt: number }[] }>();

  for (const family of listSessionFamilies(input.sessions)) {
    if (!isFamilyArchived(family, uiState, runningIds)) continue;
    resolver.noteFamily(family);
    const archivedAt = finiteNumber(familyEntry(uiState, family.root.id)?.archivedAt) ?? 0;
    const key = familyProjectKey(family);
    const group = groups.get(key);
    if (group) {
      group.families.push({ family, archivedAt });
      group.newest = Math.max(group.newest, archivedAt);
    } else {
      groups.set(key, { newest: archivedAt, families: [{ family, archivedAt }] });
    }
  }

  const rows: SidebarRow[] = [];
  const ordered = [...groups.entries()]
    .map(([key, group], index) => ({ key, group, index }))
    .sort((a, b) => compareDesc(a.group.newest, b.group.newest) || a.index - b.index);
  for (const { key, group } of ordered) {
    const project = resolver.get(key);
    const expanded = !input.collapsed?.has(key);
    rows.push({ kind: "archive-group", key: `archive:${key}`, project, count: group.families.length, expanded });
    if (!expanded) continue;
    const families = group.families
      .map((entry, index) => ({ ...entry, index }))
      .sort((a, b) => compareDesc(a.archivedAt, b.archivedAt) || a.index - b.index);
    for (const { family } of families) {
      rows.push(sessionRow(family, "archive", project, flags));
    }
  }
  return rows;
}

/**
 * Root ids of live, non-pinned, non-running, non-unread, non-selected
 * families of `projectKey` whose latestModified is older than
 * now - olderThanMs. Transient families have no file and are never archived.
 * `"all"` sets no age limit: every family that passes the rest is taken
 * (the group menu's "Archive all sessions").
 */
export function familiesToArchive(
  input: Pick<SessionTreeInput, "sessions" | "uiState" | "runningIds" | "unreadIds" | "selectedSessionId">,
  projectKey: string,
  olderThanMs: number | "all",
  now: number,
): string[] {
  const cutoff = olderThanMs === "all" ? Number.POSITIVE_INFINITY : now - olderThanMs;
  const ids: string[] = [];
  for (const family of listSessionFamilies(input.sessions)) {
    if (familyProjectKey(family) !== projectKey) continue;
    if (isFamilyArchived(family, input.uiState, input.runningIds)) continue;
    if (isFamilyPinned(family, input.uiState, input.runningIds)) continue;
    const status = familyStatus(family, input);
    if (status.running || status.unread || status.selected || status.transient) continue;
    const modified = Date.parse(family.latestModified);
    if (Number.isNaN(modified) || modified >= cutoff) continue;
    ids.push(family.root.id);
  }
  return ids;
}

/**
 * Root ids of the archived families the archive view's bulk actions take
 * (Restore all, Delete…): every archived family, or those of `projectKey`,
 * or those archived before `archivedBefore`. An archived family never runs
 * (isFamilyArchived) and always has a file.
 */
export function archivedFamilyIds(
  input: Pick<SessionTreeInput, "sessions" | "uiState" | "runningIds">,
  filter: { projectKey?: string; archivedBefore?: number } = {},
): string[] {
  const ids: string[] = [];
  for (const family of listSessionFamilies(input.sessions)) {
    if (filter.projectKey !== undefined && familyProjectKey(family) !== filter.projectKey) continue;
    if (!isFamilyArchived(family, input.uiState, input.runningIds)) continue;
    if (filter.archivedBefore !== undefined) {
      const archivedAt = finiteNumber(familyEntry(input.uiState, family.root.id)?.archivedAt);
      if (archivedAt === null || archivedAt >= filter.archivedBefore) continue;
    }
    ids.push(family.root.id);
  }
  return ids;
}

/**
 * A project group's "Delete all sessions": root ids of every family of
 * `projectKey` that has a file, pinned and archived ones included (the
 * server deletes their subagent sessions with them), and how many families
 * it keeps because they run or wait for input: deleting one would stop its
 * run. Transient families have no file to delete.
 */
export function familiesToDelete(
  input: Pick<SessionTreeInput, "sessions" | "runningIds" | "awaitingIds">,
  projectKey: string,
): { ids: string[]; running: number } {
  const ids: string[] = [];
  let running = 0;
  for (const family of listSessionFamilies(input.sessions)) {
    if (familyProjectKey(family) !== projectKey || family.root.transient) continue;
    if (anyMemberIn(family, input.runningIds) || (input.awaitingIds && anyMemberIn(family, input.awaitingIds))) {
      running++;
      continue;
    }
    ids.push(family.root.id);
  }
  return { ids, running };
}

/** Where the main tree shows a session's row (locateSessionRow()). */
interface SessionRowLocation {
  rowKey: string;
  projectKey: string;
  /** The pinned section is folded over the row. */
  unfoldPinned: boolean;
  /** The row's group is folded by an explicit choice. */
  unfoldGroup: boolean;
  /** The recent list's date section folded over the row, else null. */
  unfoldRecent: RecentSection | null;
}

/**
 * Where the main tree shows a session's row: its family's row in the pinned
 * section or in its project's group, keyed as `buildSessionTree()` keys it
 * (a subagent or a side chat is its root's row), and what hides it now: the
 * pinned section folded, or the group folded on purpose. A group closed
 * only because its project is not the current one needs nothing: opening
 * a session makes its project current. In the recent list it is the row
 * under its date section, which may be folded. Null when the main tree has
 * no row for it: not in the list (a fresh session not saved yet) or archived.
 */
export function locateSessionRow(
  input: Pick<SessionTreeInput, "sessions" | "uiState" | "runningIds" | "groupExpansion" | "pinnedCollapsed" | "listMode" | "recent">,
  sessionId: string,
): SessionRowLocation | null {
  const family = getSessionFamily(input.sessions, sessionId);
  if (!family || isFamilyArchived(family, input.uiState, input.runningIds)) return null;
  const projectKey = familyProjectKey(family);
  if (isFamilyPinned(family, input.uiState, input.runningIds)) {
    return { rowKey: `session:pinned:${family.root.id}`, projectKey, unfoldPinned: input.pinnedCollapsed, unfoldGroup: false, unfoldRecent: null };
  }
  const recent = input.listMode === "recent" ? input.recent : undefined;
  if (recent) {
    const section = recentSectionOf(family, input.runningIds, recent.today);
    return { rowKey: `session:recent:${family.root.id}`, projectKey, unfoldPinned: false, unfoldGroup: false, unfoldRecent: recent.collapsed.has(section) ? section : null };
  }
  const unfoldGroup = Object.hasOwn(input.groupExpansion, projectKey) && input.groupExpansion[projectKey] === false;
  return { rowKey: `session:group:${family.root.id}`, projectKey, unfoldPinned: false, unfoldGroup, unfoldRecent: null };
}

/** A reveal request is dropped once its row has missed this many rows updates, or this long after it was made. */
export const REVEAL_MAX_MISSES = 3;
export const REVEAL_EXPIRY_MS = 3000;

/** How many rows updates have missed one reveal request's row so far. */
export interface RevealMisses { id: number; misses: number }

/**
 * One look at the rows for a reveal request (SessionTreeReveal in
 * apps/web/src/workspace/sidebar/SessionTree.tsx): "reveal" when its row is there, "wait" for the
 * next rows update, "drop" when it is older than REVEAL_EXPIRY_MS (found or
 * not: a row that turns up later, for another reason, is not scrolled to) or
 * its row has now missed REVEAL_MAX_MISSES updates. `misses` is the count
 * so far, kept for this id only; the next one comes back with the verdict.
 */
export function revealStep(
  misses: RevealMisses | null,
  request: { id: number; at: number },
  found: boolean,
  now: number,
): { misses: RevealMisses; action: "reveal" | "wait" | "drop" } {
  const current = misses?.id === request.id ? misses : { id: request.id, misses: 0 };
  // Written so an unreadable time counts as too old.
  if (!(now - request.at <= REVEAL_EXPIRY_MS)) return { misses: current, action: "drop" };
  if (found) return { misses: current, action: "reveal" };
  const next = { id: request.id, misses: current.misses + 1 };
  return { misses: next, action: next.misses >= REVEAL_MAX_MISSES ? "drop" : "wait" };
}

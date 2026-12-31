import type { SessionFamily } from "@/lib/session-family";
import { isFamilyArchived, projectNameOf } from "@/lib/session-tree";
import type { SessionUiState, SessionUiStateRequest } from "@/lib/session-ui-state-shared";
import type { SessionInfo } from "@/lib/types";
import { workspaceKeyOf } from "@/lib/workspace-memory";

const SESSION_LIMIT = 5;
export const HOME_PROJECT_LIMIT = 4;
export const HOME_PINNED_SLOTS_KEY = "pi-web-desktop:home-pinned-slots";
const NO_ACTIVITY = Number.NEGATIVE_INFINITY;

export type HomePinnedSlots = readonly (string | null)[];
export const EMPTY_PINNED_SLOTS: HomePinnedSlots = Array.from({ length: HOME_PROJECT_LIMIT }, () => null);

export interface HomeProject {
  key: string;
  root: string;
  name: string;
  sessions: readonly SessionInfo[];
  sessionCount: number;
  modified: string | null;
}

export interface HomeDisplayedProject extends HomeProject {
  pinned: boolean;
}

export interface HomeProjectGroups {
  pinned: readonly HomeProject[];
  recent: readonly HomeProject[];
}

export interface HomeCatalog extends HomeProjectGroups {
  error: boolean;
}

export interface HomeCatalogSource {
  families: readonly SessionFamily[];
  uiState: SessionUiState | null;
  runningIds: ReadonlySet<string>;
  detailsReady: boolean;
  failed: boolean;
}

export type HomeProjectPinRequest = Extract<SessionUiStateRequest, { action: "pin-project" }>;

export function projectPinChange(project: Pick<HomeProject, "key" | "root">, pinned: boolean): HomeProjectPinRequest {
  return { action: "pin-project", projectKey: project.key, root: project.root, pinned };
}

export function normalizePinnedSlots(value: unknown, limit = HOME_PROJECT_LIMIT): (string | null)[] {
  const slots = Array.from<string | null>({ length: limit }).fill(null);
  if (!Array.isArray(value)) return slots;
  const seen = new Set<string>();
  for (let i = 0; i < limit; i++) {
    const entry = value[i];
    if (typeof entry !== "string" || !entry.trim() || seen.has(entry)) continue;
    slots[i] = entry;
    seen.add(entry);
  }
  return slots;
}

export function samePinnedSlots(a: HomePinnedSlots, b: HomePinnedSlots): boolean {
  const length = Math.max(a.length, b.length, HOME_PROJECT_LIMIT);
  for (let i = 0; i < length; i++) {
    if ((a[i] ?? null) !== (b[i] ?? null)) return false;
  }
  return true;
}

export function readHomePinnedSlots(
  storage: Pick<Storage, "getItem"> | null | undefined = typeof window === "undefined" ? null : window.localStorage,
): (string | null)[] {
  try {
    const raw = storage?.getItem(HOME_PINNED_SLOTS_KEY);
    return raw ? normalizePinnedSlots(JSON.parse(raw)) : normalizePinnedSlots(null);
  } catch {
    return normalizePinnedSlots(null);
  }
}

export function writeHomePinnedSlots(
  slots: HomePinnedSlots,
  storage: Pick<Storage, "setItem"> | null | undefined = typeof window === "undefined" ? null : window.localStorage,
): void {
  try {
    storage?.setItem(HOME_PINNED_SLOTS_KEY, JSON.stringify(normalizePinnedSlots(slots)));
  } catch {
    // Keep in-memory state when browser storage is unavailable.
  }
}

export function arrangeHomeProjects(
  pinned: readonly HomeProject[],
  recent: readonly HomeProject[],
  storedSlots: HomePinnedSlots = EMPTY_PINNED_SLOTS,
  limit = HOME_PROJECT_LIMIT,
): HomeDisplayedProject[] {
  const slots = Array.from<HomeDisplayedProject | null>({ length: limit }).fill(null);
  const pinnedByKey = new Map(pinned.map((project) => [project.key, project]));
  const placed = new Set<string>();

  // Pass 1: honor saved fixed positions for projects that remain pinned.
  for (let i = 0; i < limit; i++) {
    const key = storedSlots[i];
    if (!key || placed.has(key)) continue;
    const project = pinnedByKey.get(key);
    if (!project) continue;
    slots[i] = { ...project, pinned: true };
    placed.add(key);
  }

  // Pass 2: fill open slots with sidebar-pinned projects that have no saved slot yet.
  let nextSlot = 0;
  for (const project of pinned) {
    if (placed.has(project.key)) continue;
    while (nextSlot < limit && slots[nextSlot] !== null) nextSlot++;
    if (nextSlot >= limit) break;
    slots[nextSlot] = { ...project, pinned: true };
    placed.add(project.key);
  }

  // Pass 3: fill remaining empty slots with unpinned projects ordered by activity.
  for (const project of recent) {
    if (placed.has(project.key)) continue;
    while (nextSlot < limit && slots[nextSlot] !== null) nextSlot++;
    if (nextSlot >= limit) break;
    slots[nextSlot] = { ...project, pinned: false };
    placed.add(project.key);
  }

  return slots.filter((project): project is HomeDisplayedProject => project !== null);
}

export function reconcileHomePinnedSlots(
  storedSlots: HomePinnedSlots,
  pinned: readonly HomeProject[],
  recent: readonly HomeProject[],
  limit = HOME_PROJECT_LIMIT,
): (string | null)[] {
  const pinnedKeys = new Set(pinned.map((project) => project.key));
  const next = Array.from({ length: limit }, (_, index) => {
    const key = storedSlots[index] ?? null;
    return key && pinnedKeys.has(key) ? key : null;
  });
  const seen = new Set<string>();
  for (let i = 0; i < next.length; i++) {
    const key = next[i];
    if (!key) continue;
    if (seen.has(key)) next[i] = null;
    else seen.add(key);
  }
  const arranged = arrangeHomeProjects(pinned, recent, next, limit);
  for (let i = 0; i < arranged.length && i < limit; i++) {
    const project = arranged[i];
    if (project.pinned && !seen.has(project.key) && next[i] === null) {
      next[i] = project.key;
      seen.add(project.key);
    }
  }
  return next;
}

export function updatePinnedSlot(
  currentDisplayed: readonly HomeDisplayedProject[],
  storedSlots: HomePinnedSlots,
  projectKey: string,
  slotIndex: number,
  pinned: boolean,
  limit = HOME_PROJECT_LIMIT,
): (string | null)[] {
  const next = normalizePinnedSlots(storedSlots, limit);
  for (let i = 0; i < currentDisplayed.length && i < limit; i++) {
    const project = currentDisplayed[i];
    if (project.pinned && !next.includes(project.key) && next[i] === null) {
      next[i] = project.key;
    }
  }
  for (let i = 0; i < next.length; i++) {
    if (next[i] === projectKey) next[i] = null;
  }
  if (pinned && slotIndex >= 0 && slotIndex < limit) {
    next[slotIndex] = projectKey;
  }
  return next;
}

export function rollbackPinnedSlot(
  slots: HomePinnedSlots,
  projectKey: string,
  slotIndex: number,
  attemptedPinned: boolean,
  limit = HOME_PROJECT_LIMIT,
): (string | null)[] {
  const next = normalizePinnedSlots(slots, limit);
  if (attemptedPinned) {
    if (next[slotIndex] === projectKey) next[slotIndex] = null;
  } else if (slotIndex >= 0 && slotIndex < limit && next[slotIndex] === null && !next.includes(projectKey)) {
    next[slotIndex] = projectKey;
  }
  return next;
}

export function homeCatalog({ families, uiState, runningIds, detailsReady, failed }: HomeCatalogSource): HomeCatalog | null {
  // The sidebar can settle its first request with an empty fallback state.
  // Show no rows until actual archive flags are available.
  if (!uiState || !detailsReady) return failed ? { pinned: [], recent: [], error: true } : null;
  return { ...homeProjects(families, uiState, runningIds), error: failed };
}

function activityOf(modified: string | null): number {
  const value = modified ? Date.parse(modified) : NaN;
  return Number.isFinite(value) ? value : NO_ACTIVITY;
}

export function homeProjects(
  families: readonly SessionFamily[],
  uiState: SessionUiState,
  runningIds: ReadonlySet<string>,
): HomeProjectGroups {
  const groups = new Map<string, { root: string; sessions: SessionInfo[]; sessionCount: number; activity: number }>();
  const visible = families
    .filter(({ root }) => !root.detailsPending && (root.projectRoot ?? root.cwd).trim())
    .filter((family) => !isFamilyArchived(family, uiState, runningIds))
    .map(({ root }) => ({ session: root, activity: activityOf(root.modified) }))
    .sort((a, b) => b.activity - a.activity || a.session.id.localeCompare(b.session.id));

  // The first visible main session supplies the time and display path. Child
  // session activity can change neither the order nor the count of cards.
  for (const { session, activity } of visible) {
    const key = workspaceKeyOf(session);
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { root: session.projectRoot ?? session.cwd, sessions: [session], sessionCount: 1, activity });
    } else {
      group.sessionCount++;
      if (group.sessions.length < SESSION_LIMIT) group.sessions.push(session);
    }
  }

  const pins = new Map(Object.entries(uiState.projects));
  for (const [key, { root }] of pins) {
    if (root.trim() && !groups.has(key)) groups.set(key, { root, sessions: [], sessionCount: 0, activity: NO_ACTIVITY });
  }

  const toProject = (key: string): HomeProject => {
    const { root, sessions, sessionCount, activity } = groups.get(key)!;
    const names = uiState.projectNames;
    return {
      key,
      root,
      name: names && Object.hasOwn(names, key) ? names[key] : projectNameOf(root),
      sessions,
      sessionCount,
      modified: activity === NO_ACTIVITY ? null : sessions[0].modified,
    };
  };

  // Pinned projects keep a stable order independent of recent session activity.
  const pinnedKeys = [...pins.keys()]
    .filter((key) => groups.has(key))
    .sort((a, b) => (pins.get(a)!.pinnedAt - pins.get(b)!.pinnedAt) || a.localeCompare(b));
  const pinned = pinnedKeys.map(toProject);

  const recentKeys = [...groups.keys()]
    .filter((key) => !pins.has(key))
    .sort((a, b) => (groups.get(b)!.activity - groups.get(a)!.activity) || a.localeCompare(b))
    .slice(0, HOME_PROJECT_LIMIT);
  const recent = recentKeys.map(toProject);

  return { pinned, recent };
}

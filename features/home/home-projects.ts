import type { SessionFamily } from "@/lib/session-family";
import { isFamilyArchived, projectNameOf } from "@/lib/session-tree";
import type { SessionUiState, SessionUiStateRequest } from "@/lib/session-ui-state-shared";
import type { SessionInfo } from "@/lib/types";
import { workspaceKeyOf } from "@/lib/workspace-memory";

const SESSION_LIMIT = 5;
const RECENT_PROJECT_LIMIT = 5;
const NO_ACTIVITY = Number.NEGATIVE_INFINITY;
const folderTones = ["blue", "teal", "violet", "amber", "rose"] as const;

export function homeProjectTone(key: string) {
  // FNV-1a and a final bit mix spread keys with common directory prefixes.
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  return folderTones[((hash ^ (hash >>> 13)) >>> 0) % folderTones.length];
}


export interface HomeProject {
  key: string;
  root: string;
  name: string;
  sessions: readonly SessionInfo[];
  sessionCount: number;
  modified: string | null;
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

  const pinned: HomeProject[] = [];
  const recent: HomeProject[] = [];
  const sorted = [...groups].sort(([a, left], [b, right]) => right.activity - left.activity || a.localeCompare(b));
  for (const [key, { root, sessions, sessionCount, activity }] of sorted) {
    const target = pins.has(key) ? pinned : recent;
    if (target === recent && recent.length >= RECENT_PROJECT_LIMIT) continue;
    const names = uiState.projectNames;
    target.push({
      key,
      root,
      name: names && Object.hasOwn(names, key) ? names[key] : projectNameOf(root),
      sessions,
      sessionCount,
      modified: activity === NO_ACTIVITY ? null : sessions[0].modified,
    });
  }
  return { pinned, recent };
}

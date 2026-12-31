import type { GitLogCommit } from "@pi-web-desktop/contracts/git-log";

export const BRANCH_COLOR_COUNT = 8;

export interface GitGraphEdge {
  fromLane: number;
  toLane: number;
  colorIndex: number;
}

export interface GitGraphRow {
  commit: GitLogCommit;
  lane: number;
  colorIndex: number;
  /** Active lanes passing straight through from row above to row below. */
  passThroughLanes: Array<{ lane: number; colorIndex: number }>;
  /** Extra lanes above that converge into this commit node from the top edge. */
  incomingMergeLanes: Array<{ fromLane: number; colorIndex: number }>;
  /** Edges leaving this commit node downward toward parent lanes in the next row. */
  outgoingEdges: GitGraphEdge[];
  /** Whether the commit's own lane enters this node straight from above. */
  hasIncoming: boolean;
  maxLane: number;
}

export interface GitRefBadge {
  raw: string;
  label: string;
  kind: "head" | "tag" | "remote" | "branch";
}

/**
 * Pure topological lane assignment for a git log list (newest first).
 * Tracks which commit hash each column is waiting for so merges and branches
 * form smooth non-overlapping lanes with distinct branch colors.
 */
export function buildGitGraphRows(commits: readonly GitLogCommit[]): GitGraphRow[] {
  const lanes: Array<{ hash: string; colorIndex: number } | null> = [];
  let nextColor = 0;

  const pickColor = (): number => {
    const used = new Set<number>();
    for (const slot of lanes) {
      if (slot) used.add(slot.colorIndex % BRANCH_COLOR_COUNT);
    }
    for (let offset = 0; offset < BRANCH_COLOR_COUNT; offset += 1) {
      const candidate = (nextColor + offset) % BRANCH_COLOR_COUNT;
      if (!used.has(candidate)) {
        nextColor = (candidate + 1) % BRANCH_COLOR_COUNT;
        return candidate;
      }
    }
    const fallback = nextColor % BRANCH_COLOR_COUNT;
    nextColor = (fallback + 1) % BRANCH_COLOR_COUNT;
    return fallback;
  };

  const allocLane = (hash: string, colorIndex?: number): number => {
    const emptyIdx = lanes.findIndex((slot) => slot === null);
    const slot = { hash, colorIndex: (colorIndex ?? pickColor()) % BRANCH_COLOR_COUNT };
    if (emptyIdx >= 0) {
      lanes[emptyIdx] = slot;
      return emptyIdx;
    }
    lanes.push(slot);
    return lanes.length - 1;
  };

  return commits.map((commit) => {
    const matchingIndices: number[] = [];
    for (let i = 0; i < lanes.length; i += 1) {
      if (lanes[i]?.hash === commit.hash) matchingIndices.push(i);
    }

    const hasIncoming = matchingIndices.length > 0;
    const incomingMergeLanes: Array<{ fromLane: number; colorIndex: number }> = [];
    let lane: number;
    let colorIndex: number;
    if (hasIncoming) {
      lane = matchingIndices[0];
      colorIndex = lanes[lane]!.colorIndex;
      // Collapse duplicate lanes waiting on the same commit and connect them visually.
      for (let i = 1; i < matchingIndices.length; i += 1) {
        const extraLane = matchingIndices[i];
        incomingMergeLanes.push({ fromLane: extraLane, colorIndex: lanes[extraLane]!.colorIndex });
        lanes[extraLane] = null;
      }
    } else {
      colorIndex = pickColor();
      lane = allocLane(commit.hash, colorIndex);
    }

    const passThroughLanes: Array<{ lane: number; colorIndex: number }> = [];
    for (let i = 0; i < lanes.length; i += 1) {
      const slot = lanes[i];
      if (slot && i !== lane) {
        passThroughLanes.push({ lane: i, colorIndex: slot.colorIndex });
      }
    }

    const outgoingEdges: GitGraphEdge[] = [];
    if (commit.parents.length === 0) {
      lanes[lane] = null;
    } else {
      // First parent continues down the same lane when no other lane already tracks it.
      const [firstParent, ...extraParents] = commit.parents;
      const existingFirst = lanes.findIndex((slot, idx) => idx !== lane && slot?.hash === firstParent);
      if (existingFirst >= 0) {
        lanes[lane] = null;
        outgoingEdges.push({ fromLane: lane, toLane: existingFirst, colorIndex });
      } else {
        lanes[lane] = { hash: firstParent, colorIndex };
        outgoingEdges.push({ fromLane: lane, toLane: lane, colorIndex });
      }

      for (const parent of extraParents) {
        const existing = lanes.findIndex((slot) => slot?.hash === parent);
        if (existing >= 0) {
          outgoingEdges.push({ fromLane: lane, toLane: existing, colorIndex: lanes[existing]!.colorIndex });
        } else {
          const parentColor = pickColor();
          const parentLane = allocLane(parent, parentColor);
          outgoingEdges.push({ fromLane: lane, toLane: parentLane, colorIndex: parentColor });
        }
      }
    }

    while (lanes.length > 0 && lanes[lanes.length - 1] === null) {
      lanes.pop();
    }

    const maxLane = Math.max(
      lane,
      ...passThroughLanes.map((p) => p.lane),
      ...incomingMergeLanes.map((m) => m.fromLane),
      ...outgoingEdges.map((e) => Math.max(e.fromLane, e.toLane)),
    );

    return {
      commit,
      lane,
      colorIndex,
      passThroughLanes,
      incomingMergeLanes,
      outgoingEdges,
      hasIncoming,
      maxLane,
    };
  });
}

export function describeGitRef(ref: string, currentBranch?: string | null): GitRefBadge {
  if (ref.startsWith("tag: ")) return { raw: ref, label: ref.slice(5), kind: "tag" };
  if (currentBranch && ref === currentBranch) return { raw: ref, label: ref, kind: "head" };
  if (/^(?:origin|upstream|remote)\//.test(ref)) return { raw: ref, label: ref, kind: "remote" };
  return { raw: ref, label: ref, kind: "branch" };
}

export function parseGitRefs(raw: string): string[] {
  if (!raw.trim()) return [];
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => part.replace(/^HEAD -> /, ""))
    .filter((part) => part !== "HEAD" && !part.endsWith("/HEAD"));
}

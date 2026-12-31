import type { GitLogCommit } from "@pi-web-desktop/contracts/git-log";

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
  /** Edges leaving this commit node downward toward parent lanes in the next row. */
  outgoingEdges: GitGraphEdge[];
  /** Lanes entering this commit node from above (when it was expected by a child). */
  hasIncoming: boolean;
  maxLane: number;
}

/**
 * Pure topological lane assignment for a git log list (newest first).
 * Tracks which commit hash each column is waiting for so merges and branches
 * form smooth non-overlapping lanes.
 */
export function buildGitGraphRows(commits: readonly GitLogCommit[]): GitGraphRow[] {
  const lanes: Array<{ hash: string; colorIndex: number } | null> = [];
  let nextColor = 0;

  const allocLane = (hash: string, colorIndex?: number): number => {
    const emptyIdx = lanes.findIndex((slot) => slot === null);
    const slot = { hash, colorIndex: colorIndex ?? nextColor++ };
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
    let lane: number;
    let colorIndex: number;
    if (hasIncoming) {
      lane = matchingIndices[0];
      colorIndex = lanes[lane]!.colorIndex;
      // Collapse duplicate lanes waiting on the same commit.
      for (let i = 1; i < matchingIndices.length; i += 1) {
        lanes[matchingIndices[i]] = null;
      }
    } else {
      colorIndex = nextColor++;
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
          const parentColor = nextColor++;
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
      ...outgoingEdges.map((e) => Math.max(e.fromLane, e.toLane)),
    );

    return {
      commit,
      lane,
      colorIndex,
      passThroughLanes,
      outgoingEdges,
      hasIncoming,
      maxLane,
    };
  });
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

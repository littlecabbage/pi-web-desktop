import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { ProjectCacheState } from "@pi-web-desktop/core/git/projects";
import { createWorktrees } from "@pi-web-desktop/core/git/worktrees";
import { desktopEnv } from "../bin/desktop-env.js";
import { allowFileRoot } from "./allowed-roots";
import { projectGitEnvironment } from "./git-environment";

export type { ProjectInfo } from "@pi-web-desktop/core/git/projects";
export {
  findCurrentWorktreePath, WorktreeAccessError, WorktreeBranchInUseError,
  worktreeHasUncommittedFiles, worktreeRemovalRequiresForce, type WorktreeInfo,
} from "@pi-web-desktop/core/git/worktrees";

declare global {
  var __piProjectCache: ProjectCacheState["__piProjectCache"];
  var __piProjectRefresh: ProjectCacheState["__piProjectRefresh"];
  var __piProjectCacheGeneration: ProjectCacheState["__piProjectCacheGeneration"];
}

const execFileAsync = promisify(execFile);

async function git(cwd: string, args: string[], timeoutMs = 10_000): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-C", cwd, ...args], {
    timeout: timeoutMs,
    maxBuffer: 1024 * 1024,
    // Pin the message locale so error-text matching (e.g. the dirty-worktree
    // detection in the DELETE route) works regardless of system language.
    env: projectGitEnvironment(),
  });
  return stdout.trim();
}

export const {
  workspaceWorktrees, resolveProject, inferRemovedWorktree, invalidateProjectCache,
  isWorktreeRoot, listWorktrees, resolveWorktreeBaseDir, addWorktree, removeWorktree,
} = createWorktrees({
  host: globalThis,
  git,
  allowFileRoot,
  worktreeBaseSuffix: () => desktopEnv("WORKTREE_BASE_SUFFIX")?.trim() || "-worktrees",
});

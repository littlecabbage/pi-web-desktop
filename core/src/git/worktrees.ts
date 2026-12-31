import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { samePath, toNativePath } from "../security/paths.ts";
import { isExistingPathWithinRoots, isPathWithinRoots } from "../security/path-security.ts";
import { createProjectResolver, realPathOrSelf, realPathOrSelfAsync, type ProjectContext } from "./projects.ts";

export interface WorktreeInfo {
  path: string;
  branch: string | null;
  isMain: boolean;
}

function findWorktreeByPath(worktrees: readonly WorktreeInfo[], candidate: string): WorktreeInfo | undefined {
  return worktrees.find((worktree) => samePath(worktree.path, candidate));
}

export function findCurrentWorktreePath(worktrees: readonly WorktreeInfo[], cwd: string): string | null {
  return findWorktreeByPath(worktrees, realPathOrSelf(cwd))?.path ?? null;
}

function sanitizeBranchForDir(branch: string): string {
  return branch.replace(/[\/\\:*?"<>|\s]+/g, "-").replace(/^-+|-+$/g, "");
}

/**
 * A branch git will not check out twice: it is the branch of another worktree.
 * `missing`: that worktree's folder is gone, and git keeps the branch until
 * `git worktree prune` clears the entry (never run here).
 */
export class WorktreeBranchInUseError extends Error {
  readonly branch: string;
  readonly worktreePath: string;
  readonly missing: boolean;

  constructor(branch: string, worktreePath: string, missing: boolean) {
    super(missing
      ? `Branch '${branch}' belongs to a worktree whose folder is gone: ${worktreePath}; git worktree prune clears it`
      : `Branch '${branch}' is already checked out at ${worktreePath}`);
    this.branch = branch;
    this.worktreePath = worktreePath;
    this.missing = missing;
  }
}

/**
 * Git refuses to remove a dirty worktree, or one containing initialized
 * submodules, without --force. A locked worktree needs a double force and is
 * deliberately not matched: offering a single force there would just fail.
 */
export function worktreeRemovalRequiresForce(message: string): boolean {
  return worktreeHasUncommittedFiles(message) || /containing submodules/i.test(message);
}

/** The refusal is about modified or untracked files, not initialized submodules. */
export function worktreeHasUncommittedFiles(message: string): boolean {
  return /contains modified or untracked files|is dirty/i.test(message);
}

function extractGitError(error: unknown): string {
  const stderr = (error as { stderr?: string }).stderr;
  if (typeof stderr === "string" && stderr.trim()) return stderr.trim();
  return error instanceof Error ? error.message : String(error);
}

export class WorktreeAccessError extends Error {}

function checkCwdAllowed(cwd: string, roots: ReadonlySet<string>) {
  if (!isPathWithinRoots(cwd, roots) || !isExistingPathWithinRoots(cwd, roots)) {
    throw new WorktreeAccessError("Access denied");
  }
}

export function createWorktrees(context: ProjectContext & { allowFileRoot(root: string): void }) {
  const { git, worktreeBaseSuffix, allowFileRoot } = context;
  const { repoRootFromCommonDir, resolveProject, inferRemovedWorktree, invalidateProjectCache } = createProjectResolver(context);

  /** Main repo root (parent of the shared .git dir, or a bare clone), or throws for non-git dirs */
  async function getRepoRoot(cwd: string): Promise<string> {
    const commonDir = await git(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
    return realPathOrSelf(await repoRootFromCommonDir(toNativePath(commonDir)));
  }

  /** Every worktree git has registered, `missing` when it is prunable or its folder is gone. */
  async function listRegisteredWorktrees(cwd: string): Promise<{ path: string; branch: string | null; missing: boolean }[]> {
    const out = await git(cwd, ["worktree", "list", "--porcelain"]);
    const worktrees: { path: string; branch: string | null; missing: boolean }[] = [];
    let current: { path: string; branch?: string; prunable?: boolean } | null = null;
    let mainIsBare = false;

    const flush = () => {
      if (current?.path) {
        worktrees.push({
          path: current.path,
          branch: current.branch ?? null,
          missing: current.prunable === true || !existsSync(current.path),
        });
      }
      current = null;
    };

    for (const line of out.split("\n")) {
      if (line.startsWith("worktree ")) {
        flush();
        current = { path: toNativePath(line.slice("worktree ".length).trim()) };
      } else if (line.trim() === "bare" && current && worktrees.length === 0) {
        mainIsBare = true;
      } else if (line.startsWith("branch ") && current) {
        current.branch = line.slice("branch ".length).trim().replace(/^refs\/heads\//, "");
      } else if (line.startsWith("prunable") && current) {
        current.prunable = true;
      } else if (line.trim() === "") {
        flush();
      }
    }
    flush();
    // For a submodule, git names its git dir in .git/modules as the main worktree,
    // not the checkout that holds the files. A checkout holds a `.git`: no git run.
    const [main] = worktrees;
    if (main && !mainIsBare && !existsSync(join(main.path, ".git"))) {
      const commonDir = toNativePath(await git(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"]));
      if (samePath(main.path, commonDir)) {
        const checkout = await repoRootFromCommonDir(commonDir);
        if (!samePath(checkout, commonDir)) Object.assign(main, { path: checkout, missing: !existsSync(checkout) });
      }
    }
    return worktrees;
  }

  async function listWorktrees(cwd: string): Promise<WorktreeInfo[]> {
    // Prunable worktrees point at missing/broken gitdirs and cannot be browsed
    // or selected usefully. Also skip vanished paths even if git has not marked
    // them prunable yet.
    return (await listRegisteredWorktrees(cwd))
      .filter((worktree) => !worktree.missing)
      .map(({ path, branch }, index) => ({ path, branch, isMain: index === 0 }));
  }

  /**
   * Whether `cwd` is a repository root (main checkout, bare clone, or `.bare`
   * project root) or a linked worktree's top-level directory, rather than a
   * subdirectory inside a repository. Returns `null` when `cwd` is outside a
   * Git repository (or Git refuses it).
   */
  async function isWorktreeRoot(cwd: string): Promise<boolean | null> {
    let repoRoot: string;
    try {
      repoRoot = await getRepoRoot(cwd);
    } catch {
      return null;
    }
    const realCwd = await realPathOrSelfAsync(cwd);
    if (samePath(repoRoot, realCwd)) return true;
    try {
      return findCurrentWorktreePath(await listWorktrees(cwd), realCwd) !== null;
    } catch {
      return false;
    }
  }

  /**
   * The base folder for a repository's linked checkouts. Joined with `concat()`: `next build`
   * traces the files a path may name, and reads `resolve()` of an all-variable template string
   * as every file of the project, agent worktrees included (`lib/file-tracing.test.mjs`).
   */
  function resolveWorktreeBaseDir(repoRoot: string): string {
    return resolve(resolve(repoRoot).concat(worktreeBaseSuffix()));
  }

  async function addWorktree(cwd: string, branch: string): Promise<{ path: string; branch: string }> {
    const trimmed = branch.trim();
    if (!trimmed) throw new Error("Branch name is required");

    const dirName = sanitizeBranchForDir(trimmed);
    if (!dirName) throw new Error(`Invalid branch name: ${branch}`);

    const repoRoot = await getRepoRoot(cwd);
    // Before the folder check: a branch pi-web already made a worktree for also
    // has its folder, and the answer is where that checkout is, not the folder.
    // Missing entries too: a deleted folder's entry still holds the branch.
    const holder = (await listRegisteredWorktrees(repoRoot)).find((worktree) => worktree.branch === trimmed);
    if (holder) throw new WorktreeBranchInUseError(trimmed, holder.path, holder.missing);
    const baseDir = resolveWorktreeBaseDir(repoRoot);
    const worktreePath = join(baseDir, dirName);
    if (existsSync(worktreePath)) {
      throw new Error(`Directory already exists: ${worktreePath}`);
    }
    mkdirSync(baseDir, { recursive: true });

    // Reuse the branch if it already exists, otherwise create it (from the
    // already-fetched remote tip when available, else local HEAD). We do not
    // fetch here: worktree creation must stay a local, offline-safe operation.
    let branchExists = false;
    try {
      await git(repoRoot, ["rev-parse", "--verify", "--quiet", `refs/heads/${trimmed}`]);
      branchExists = true;
    } catch {
      branchExists = false;
    }

    try {
      // Large repos (30k+ files) can take minutes to checkout.
      const WORKTREE_TIMEOUT = 5 * 60_000;
      if (branchExists) {
        await git(repoRoot, ["worktree", "add", "--", worktreePath, trimmed], WORKTREE_TIMEOUT);
      } else {
        // New branch: prefer the remote-tracking tip (refs/remotes/origin/<branch>)
        // over local HEAD when the user already fetched it; fall back to HEAD.
        let startFrom: string | undefined;
        try {
          await git(repoRoot, ["rev-parse", "--verify", "--quiet", `refs/remotes/origin/${trimmed}`]);
          startFrom = `refs/remotes/origin/${trimmed}`;
        } catch {
          startFrom = undefined;
        }
        const addArgs = ["worktree", "add", "-b", trimmed, "--", worktreePath];
        if (startFrom) addArgs.push(startFrom);
        await git(repoRoot, addArgs, WORKTREE_TIMEOUT);
      }
    } catch (error) {
      throw new Error(extractGitError(error));
    }

    allowFileRoot(worktreePath);
    invalidateProjectCache();
    return { path: worktreePath, branch: trimmed };
  }

  async function removeWorktree(cwd: string, worktreePath: string, force = false): Promise<void> {
    const worktrees = await listWorktrees(cwd);
    // Git reports worktrees by their real path; the caller's may run through a link
    // (macOS's /var and /tmp are links to /private/...).
    const target = findWorktreeByPath(worktrees, realPathOrSelf(worktreePath));
    if (!target) throw new Error(`Not a worktree of this repository: ${worktreePath}`);
    if (target.isMain) throw new Error("Cannot remove the main worktree");

    try {
      await git(cwd, ["worktree", "remove", ...(force ? ["--force"] : []), target.path]);
    } catch (error) {
      throw new Error(extractGitError(error));
    }
    invalidateProjectCache();
  }

  /** True when `repoRoot`'s worktree list answers and `cwd` is none of its checkouts. */
  async function isRemovedFrom(repoRoot: string, cwd: string): Promise<boolean> {
    try {
      return findCurrentWorktreePath(await listWorktrees(repoRoot), cwd) === null;
    } catch {
      return false;
    }
  }

  async function list(cwd: string, roots: ReadonlySet<string>) {
    // Only disclose that a directory is missing for a name already granted.
    if (!existsSync(cwd) && isPathWithinRoots(cwd, roots)) return null;
    checkCwdAllowed(cwd, roots);
    const project = await resolveProject(cwd);
    let worktrees: WorktreeInfo[] = [];
    let currentWorktreePath: string | null = null;
    let isGit = true;
    let removedWorktree = false;
    try {
      worktrees = await listWorktrees(cwd);
      currentWorktreePath = findCurrentWorktreePath(worktrees, cwd);
    } catch {
      isGit = false;
      // Git refused a folder resolveProject() takes for a linked worktree:
      // maybe one removed with its folder still standing (an interrupted
      // removal, or something that recreated it), no place for a new session
      // just as when the folder is gone (#1875, #1925). Only the repository
      // can say so: a live worktree fails here too (a timeout, ownership).
      removedWorktree = project.isWorktree && await isRemovedFrom(project.projectRoot, cwd);
    }
    if (project.isTopLevel && currentWorktreePath !== null) {
      // Every listed path is a git-verified worktree of this project; allow the
      // file explorer to browse them even before they have any session (the
      // in-memory allowlist from addWorktree does not survive server restarts).
      for (const w of worktrees) allowFileRoot(w.path);
    } else {
      // A subdirectory keeps its own project root and file allow-list boundary:
      // keep `isGit` for the sidebar's disabled "Open repo root" guide, but do
      // not expose or grant file access to the enclosing repo or its worktrees.
      worktrees = [];
      currentWorktreePath = null;
    }
    return {
      projectRoot: project.projectRoot,
      isGit,
      isTopLevel: project.isTopLevel,
      currentWorktreePath,
      worktrees,
      ...(removedWorktree ? { removedWorktree: true } : {}),
    };
  }

  // Managing worktrees from a subdirectory would grant access to its enclosing
  // repository. A non-repository still gets the original Git refusal.
  async function checkWorktreeRoot(cwd: string) {
    if (await isWorktreeRoot(cwd) === false) {
      throw new WorktreeAccessError("Worktrees can only be managed from a repository or worktree root");
    }
  }

  // UI requests carry the current file grants. Internal agents manage their
  // own checkouts under the session's existing isolation rules.
  const workspaceWorktrees = {
    list,
    async add(cwd: string, branch: string, roots: ReadonlySet<string>) {
      checkCwdAllowed(cwd, roots);
      if (!existsSync(cwd)) throw new Error(`Directory does not exist: ${cwd}`);
      await checkWorktreeRoot(cwd);
      return addWorktree(cwd, branch);
    },
    async remove(cwd: string, path: string, force: boolean, roots: ReadonlySet<string>) {
      checkCwdAllowed(cwd, roots);
      await checkWorktreeRoot(cwd);
      return removeWorktree(cwd, path, force);
    },
  };
  return {
    workspaceWorktrees, resolveProject, inferRemovedWorktree, invalidateProjectCache,
    isWorktreeRoot, listWorktrees, resolveWorktreeBaseDir, addWorktree, removeWorktree,
  };
}

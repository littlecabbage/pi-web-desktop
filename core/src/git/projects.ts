import { existsSync, readFileSync, realpath, realpathSync } from "node:fs";
import { access, lstat } from "node:fs/promises";
import { basename, dirname, join, normalize, resolve } from "node:path";
import { promisify } from "node:util";
import { samePath, toNativePath } from "../security/paths.ts";

export interface ProjectInfo {
  projectRoot: string;
  /** Current branch of the cwd, null for non-git dirs or detached HEAD */
  branch: string | null;
  /** True when cwd is a linked worktree (not the main checkout) */
  isWorktree: boolean;
  /** True when cwd is the top-level directory of a checkout (main or linked).
   *  False for repo subdirectories and non-git dirs — the worktree switcher
   *  is only meaningful at the top level. */
  isTopLevel: boolean;
}

export interface ProjectCacheState {
  __piProjectCache?: Map<string, { info: ProjectInfo; expiresAt: number }>;
  __piProjectRefresh?: Map<string, Promise<ProjectInfo>>;
  __piProjectCacheGeneration?: number;
}

export interface ProjectContext {
  git(cwd: string, args: string[], timeoutMs?: number): Promise<string>;
  worktreeBaseSuffix(): string;
  host: ProjectCacheState;
}

const PROJECT_CACHE_TTL_MS = 60_000;
const REPOSITORY_PATH_ARGS = ["rev-parse", "--path-format=absolute", "--git-common-dir", "--git-dir", "--show-toplevel"];

/** Spawn failures that clear up on their own: out of fds, processes or memory. */
const TRANSIENT_SPAWN_CODES = new Set(["EMFILE", "ENFILE", "EAGAIN", "ENOMEM"]);

/**
 * A git run that never gave its answer: the spawn failed for want of
 * resources, or git was killed (the timeout). Anything git itself exits with
 * (outside a repository, at a mount point, dubious ownership, a broken .git)
 * and a missing git binary are the folder's answer for now, cached like a
 * resolved repo; caching them also keeps a permanently broken cwd from
 * spawning git and logging on every session list.
 */
function isTransientGitError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const { code, killed, signal } = error as { code?: unknown; killed?: unknown; signal?: unknown };
  return killed === true || (typeof signal === "string" && signal !== "")
    || (typeof code === "string" && TRANSIENT_SPAWN_CODES.has(code));
}

export function realPathOrSelf(filePath: string): string {
  try {
    return realpathSync(filePath);
  } catch {
    return filePath;
  }
}

const projectFallback = (cwd: string): ProjectInfo => ({
  projectRoot: cwd, branch: null, isWorktree: false, isTopLevel: false,
});

function pathExists(filePath: string): Promise<boolean> {
  return access(filePath).then(() => true, () => false);
}

const realpathAsync = promisify(realpath);

// Node's JS realpath, as `realpathSync`: `fs/promises.realpath` is the OS one, which on macOS
// rewrites a cwd's letter case and on Windows resolves `subst` drives, so a project would
// group differently from the sync path.
export function realPathOrSelfAsync(filePath: string): Promise<string> {
  return realpathAsync(filePath).catch(() => filePath);
}

/** git's refusal of `HEAD` as a revision: a branch with no commit yet (a fresh `git init`). */
function isUnbornHeadError(error: unknown): boolean {
  const stderr = (error as { stderr?: unknown } | null)?.stderr;
  return typeof stderr === "string" && stderr.includes("ambiguous argument 'HEAD': unknown revision");
}

export function createProjectResolver({ git, worktreeBaseSuffix, host }: ProjectContext) {
  function getProjectCache(): Map<string, { info: ProjectInfo; expiresAt: number }> {
    if (!host.__piProjectCache) host.__piProjectCache = new Map();
    return host.__piProjectCache;
  }

  function invalidateProjectCache(): void {
    host.__piProjectCache?.clear();
    host.__piProjectCacheGeneration = (host.__piProjectCacheGeneration ?? 0) + 1;
    host.__piProjectRefresh?.clear();
  }

  /**
   * The folder a repository's worktrees group under, from its common git dir.
   * A checkout's `.git` stands in that folder, and so does a bare repo that a
   * `.git` file beside it points at (`project/.bare`). Any other bare clone
   * (`parent/repo.git`) is its own root: its parent may hold other repositories,
   * whose worktrees would otherwise all land in one project.
   */
  async function repoRootFromCommonDir(commonDir: string): Promise<string> {
    const parent = dirname(commonDir);
    if (basename(commonDir) === ".git") return parent;
    // A submodule's git dir (`.git/modules/<name>`) is kept apart from its checkout
    // and names it as `core.worktree`, relative to itself. Only a checkout whose
    // `.git` file points back counts: a git dir's config alone never moves the root.
    const candidates = [parent];
    try {
      const configured = await git(commonDir, ["config", "--file", join(commonDir, "config"), "--get", "core.worktree"]);
      if (configured) candidates.unshift(resolve(commonDir, configured));
    } catch {
      // Not set (a bare clone), or unreadable.
    }
    for (const candidate of candidates) {
      try {
        const match = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(join(candidate, ".git"), "utf8"));
        if (match && samePath(realPathOrSelf(resolve(candidate, match[1])), realPathOrSelf(commonDir))) return candidate;
      } catch {
        // No `.git` file there (a `.git` directory belongs to another repo).
      }
    }
    return commonDir;
  }

  const inferredRepoChecks = new Map<string, Promise<string | null>>();

  function checkInferredRepo(repoRoot: string): Promise<string | null> {
    const current = inferredRepoChecks.get(repoRoot);
    if (current) return current;
    const task = (async () => {
      const isRepo = await pathExists(join(repoRoot, ".git"))
        || (await Promise.all(["HEAD", "objects", "refs"].map((name) => pathExists(join(repoRoot, name))))).every(Boolean);
      return isRepo ? realPathOrSelfAsync(repoRoot) : null;
    })().finally(() => inferredRepoChecks.delete(repoRoot));
    inferredRepoChecks.set(repoRoot, task);
    return task;
  }

  async function inferRemovedWorktreeAsync(cwd: string): Promise<ProjectInfo | null> {
    const repoRoot = removedWorktreeRepo(cwd);
    const projectRoot = repoRoot && await checkInferredRepo(repoRoot);
    return projectRoot ? { projectRoot, branch: basename(cwd), isWorktree: true, isTopLevel: true } : null;
  }

  function removedWorktreeRepo(cwd: string): string | null {
    // Spelled as `resolveWorktreeBaseDir()` resolves it: the platform's separators
    // (`/wt` is `\wt` on Windows) and no trailing one.
    const suffix = normalize(worktreeBaseSuffix()).replace(/[\\/]+$/, "");
    const parent = dirname(cwd);
    if (!suffix || !parent.endsWith(suffix)) return null;
    return parent.slice(0, -suffix.length) || null;
  }

  /**
   * addWorktree() places worktrees in `<repoRoot>-worktrees/<dir>`. When such a
   * directory no longer exists (worktree removed), group its sessions back
   * under the main repo instead of letting them dangle as a phantom project.
   * The dir name is the sanitized branch name — close enough for display.
   *
   * Inference is by that naming convention and a sibling that is a repository
   * (`<repoRoot>/.git`, or a bare clone), never by `git worktree list`: `git worktree remove`
   * deletes the directory *and* its admin entry, so nothing survives to ask. It names one
   * folder and nothing else — the parent of the cwd with `PI_WEB_DESKTOP_WORKTREE_BASE_SUFFIX` stripped.
   * `/api/models`, which answers *for* such a cwd, takes the repo as just another cwd and
   * re-checks it against the allowed roots itself. `resolveProject()` asks the same
   * question without blocking (`inferRemovedWorktreeAsync()`).
   */
  function inferRemovedWorktree(cwd: string): ProjectInfo | null {
    const repoRoot = removedWorktreeRepo(cwd);
    if (!repoRoot) return null;
    // A bare clone has no `.git`; git takes HEAD, objects/ and refs/ for a git dir.
    const isRepo = existsSync(join(repoRoot, ".git"))
      || ["HEAD", "objects", "refs"].every((name) => existsSync(join(repoRoot, name)));
    if (!isRepo) return null;
    return { projectRoot: realPathOrSelf(repoRoot), branch: basename(cwd), isWorktree: true, isTopLevel: true };
  }

  /**
   * Resolve a cwd's project identity with stale-while-revalidate caching.
   *
   * Within PROJECT_CACHE_TTL_MS the cached value is returned directly. After
   * that the stale value is still returned immediately while a background
   * refresh re-runs git; callers (chiefly the session list, which fans out over
   * every project cwd) therefore never wait on git subprocesses once a cwd has
   * been resolved once. Concurrent lookups for the same cwd, cold or stale, share one promise.
   * add/removeWorktree invalidate eagerly via invalidateProjectCache().
   *
   * Transient git failures are the exception: the caller gets a cwd-only
   * fallback for that request only, never cached, so a failing git cannot pin
   * a phantom project identity (and the error is logged).
   */
  async function resolveProject(cwd: string): Promise<ProjectInfo> {
    const cache = getProjectCache();
    const cached = cache.get(cwd);
    const now = Date.now();
    if (cached && cached.expiresAt > now) return cached.info;

    const task = refreshProject(cwd);
    if (cached) {
      void task.catch(() => undefined);
      return cached.info;
    }

    try {
      return await task;
    } catch (error) {
      // A transient failure must not pin a phantom project identity.
      console.error(`[pi-web] resolveProject: git failed for ${cwd}, not cached: ${error instanceof Error ? error.message : String(error)}`);
      return projectFallback(cwd);
    }
  }

  function refreshProject(cwd: string): Promise<ProjectInfo> {
    const inflight = (host.__piProjectRefresh ??= new Map<string, Promise<ProjectInfo>>());
    const current = inflight.get(cwd);
    if (current) return current;
    const generation = host.__piProjectCacheGeneration ?? 0;
    const task = resolveProjectUncached(cwd)
      .then((info) => {
        if ((host.__piProjectCacheGeneration ?? 0) === generation) {
          getProjectCache().set(cwd, { info, expiresAt: Date.now() + PROJECT_CACHE_TTL_MS });
        }
        return info;
      })
      .finally(() => {
        if (inflight.get(cwd) === task) inflight.delete(cwd);
      });
    inflight.set(cwd, task);
    return task;
  }

  /**
   * The common git dir, git dir, top level and current branch (`HEAD` when detached),
   * in one git run. Before the first commit `--abbrev-ref HEAD` has no revision to name
   * and fails the whole run, so the paths are asked again without it and the branch
   * is read from where HEAD points.
   */
  async function readRepositoryAndBranch(cwd: string): Promise<string[]> {
    try {
      const out = await git(cwd, [...REPOSITORY_PATH_ARGS, "--abbrev-ref", "HEAD"]);
      return out.split("\n").map((l) => l.trim());
    } catch (error) {
      if (!isUnbornHeadError(error)) throw error;
      const paths = (await git(cwd, REPOSITORY_PATH_ARGS)).split("\n").map((l) => l.trim());
      return [...paths.slice(0, 3), await git(cwd, ["symbolic-ref", "-q", "--short", "HEAD"])];
    }
  }

  async function resolveProjectUncached(cwd: string): Promise<ProjectInfo> {
    let info: ProjectInfo;
    try {
      if (!await pathExists(cwd)) {
        return (await inferRemovedWorktreeAsync(cwd)) ?? projectFallback(cwd);
      }
      const [commonDirRaw, gitDirRaw, toplevelRaw, ref] = await readRepositoryAndBranch(cwd);
      // Only the first three lines are paths — `ref` is a branch name and must
      // keep its forward slashes (`feature/foo`).
      const [commonDir, gitDir, toplevel] = [commonDirRaw, gitDirRaw, toplevelRaw].map(toNativePath);
      // git prints resolved (symlink-free) paths; normalize cwd the same way
      const realCwd = await realPathOrSelfAsync(cwd);
      // For a linked worktree, --git-dir differs from --git-common-dir.
      // Only collapse *worktree toplevels* into the main repo. A session whose
      // cwd is a subdirectory of a repo keeps its own project identity —
      // grouping subdirs under the repo root would change where new sessions
      // are created for existing users. samePath, never `===`: git prints POSIX
      // paths on Windows, where raw equality is always false and hides the
      // worktree switcher.
      const isTopLevel = samePath(toplevel, realCwd);
      const isWorktreeTopLevel = !samePath(gitDir, commonDir) && isTopLevel;
      const topLevelProjectRoot = isWorktreeTopLevel ? await repoRootFromCommonDir(commonDir) : toplevel;
      info = {
        projectRoot: isTopLevel ? await realPathOrSelfAsync(topLevelProjectRoot) : cwd,
        branch: ref && ref !== "HEAD" ? ref : null,
        isWorktree: isWorktreeTopLevel,
        isTopLevel,
      };
    } catch (error) {
      // A transient failure propagates so resolveProject keeps it out of the
      // cache; whatever git itself answered is this folder's identity for now.
      // A checkout still standing after an interrupted `git worktree remove`
      // (its `.git` file deleted, or pointing at the admin dir git already
      // removed) is the same worktree as one whose folder is gone, and groups
      // back the same way. A `.git` directory is a repository of its own, never
      // a linked worktree, however git refused it (dubious ownership, damage).
      if (isTransientGitError(error)) throw error;
      const ownRepository = await lstat(join(cwd, ".git")).then((s) => s.isDirectory(), () => false);
      info = (ownRepository ? null : await inferRemovedWorktreeAsync(cwd)) ?? projectFallback(cwd);
    }

    return info;
  }

  return { repoRootFromCommonDir, resolveProject, inferRemovedWorktree, invalidateProjectCache };
}

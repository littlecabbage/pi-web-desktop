import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const GIT_TIMEOUT_MS = 10_000;
const GIT_STATUS_MAX_BUFFER = 8 * 1024 * 1024;

/** What one git child gets: a bigger buffer, and the request whose abort kills it. */
interface GitRunOptions {
  maxBuffer?: number;
  signal?: AbortSignal;
}

// `git diff` refreshes the index's stat cache under `.git/index.lock` once it met a
// file whose stat changed but whose content did not, and `GIT_OPTIONAL_LOCKS=0`
// does not stop that: these diffs only read.
const READ_ONLY_GIT_CONFIG = ["-c", "diff.autoRefreshIndex=false"];

export function createReadOnlyGit(readOnlyGitEnvironment: () => NodeJS.ProcessEnv) {
  async function git(
    cwd: string,
    args: string[],
    { maxBuffer = GIT_STATUS_MAX_BUFFER, signal }: GitRunOptions = {},
  ): Promise<string> {
    signal?.throwIfAborted();
    const { stdout } = await execFileAsync("git", ["-C", cwd, ...READ_ONLY_GIT_CONFIG, ...args], {
      timeout: GIT_TIMEOUT_MS,
      maxBuffer,
      env: readOnlyGitEnvironment(),
      signal,
    });
    signal?.throwIfAborted();
    return stdout;
  }

  async function findRepositoryRoot(cwd: string, signal?: AbortSignal): Promise<string | null> {
    try {
      return (await git(cwd, ["rev-parse", "--show-toplevel"], { signal })).replace(/\r?\n$/, "") || null;
    } catch {
      signal?.throwIfAborted();
      return null;
    }
  }

  return { git, findRepositoryRoot };
}

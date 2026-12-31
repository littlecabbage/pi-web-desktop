import { statSync } from "node:fs";
import { parseGitLogLimit, type GitLogCommit, type GitLogQuery, type GitLogResult } from "@pi-web-desktop/contracts/git-log";
import { isWindowsAbsolutePath } from "@pi-web-desktop/contracts/paths";
import { isExistingPathWithinRoots, isPathWithinRoots } from "../security/path-security.ts";
import { createReadOnlyGit } from "./read-only.ts";

interface GitLogScope {
  getAllowedRoots(): Promise<ReadonlySet<string>>;
  readOnlyGitEnvironment(): NodeJS.ProcessEnv;
}

function parseLogRefs(raw: string): string[] {
  if (!raw.trim()) return [];
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => part.replace(/^HEAD -> /, ""))
    .filter((part) => part !== "HEAD" && !part.endsWith("/HEAD"));
}

export async function readGitLog(
  { cwd, limit }: GitLogQuery,
  scope: GitLogScope,
  signal?: AbortSignal,
): Promise<GitLogResult> {
  signal?.throwIfAborted();
  if (!cwd || (!cwd.startsWith("/") && !isWindowsAbsolutePath(cwd))) {
    return { status: 400, body: { error: "cwd must be an absolute path" } };
  }

  // Check the spelling before disclosing whether the path exists, then check
  // the resolved destination as well in case the directory is a symlink.
  const roots = await scope.getAllowedRoots();
  signal?.throwIfAborted();
  if (!isPathWithinRoots(cwd, roots)) {
    return { status: 403, body: { error: "Access denied" } };
  }
  let entry;
  try {
    entry = statSync(cwd);
  } catch {
    return { status: 404, body: { error: "Directory not found" } };
  }
  if (!entry.isDirectory()) {
    return { status: 400, body: { error: "Not a directory" } };
  }
  if (!isExistingPathWithinRoots(cwd, roots)) {
    return { status: 403, body: { error: "Access denied" } };
  }

  const { git, findRepositoryRoot } = createReadOnlyGit(scope.readOnlyGitEnvironment);
  const repositoryRoot = await findRepositoryRoot(cwd, signal);
  if (!repositoryRoot) {
    return { status: 200, body: { isGitRepository: false, branch: null, commits: [] } };
  }

  let branch: string | null = null;
  try {
    const rawBranch = (await git(repositoryRoot, ["rev-parse", "--abbrev-ref", "HEAD"], { signal })).trim();
    if (rawBranch && rawBranch !== "HEAD") branch = rawBranch;
  } catch {
    signal?.throwIfAborted();
    // Unborn or detached HEAD.
  }

  let stdout = "";
  try {
    stdout = await git(repositoryRoot, [
      "log",
      "--all",
      "--topo-order",
      "-n",
      String(parseGitLogLimit(limit)),
      "--format=%H%x1f%h%x1f%P%x1f%D%x1f%s%x1f%an%x1f%ct%x1e",
    ], { signal });
  } catch {
    signal?.throwIfAborted();
    return { status: 200, body: { isGitRepository: true, branch, commits: [] } };
  }

  const commits: GitLogCommit[] = [];
  for (const record of stdout.split("\x1e")) {
    const trimmed = record.trim();
    if (!trimmed) continue;
    const [hash = "", shortHash = "", parentsRaw = "", refsRaw = "", subject = "", author = "", tsRaw = "0"] = trimmed.split("\x1f");
    if (!hash) continue;
    const timestamp = Number(tsRaw);
    commits.push({
      hash,
      shortHash: shortHash || hash.slice(0, 7),
      parents: parentsRaw.trim() ? parentsRaw.trim().split(/\s+/) : [],
      refs: parseLogRefs(refsRaw),
      subject,
      author,
      timestamp: Number.isFinite(timestamp) ? timestamp : 0,
    });
  }

  return { status: 200, body: { isGitRepository: true, branch, commits } };
}

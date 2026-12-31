import { parseGitLogLimit, type GitLogCommit, type GitLogQuery, type GitLogResult } from "@pi-web-desktop/contracts/git-log";
import { authorizeGitDirectory, type GitReadScope } from "./access.ts";
import { createReadOnlyGit } from "./read-only.ts";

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
  query: GitLogQuery,
  scope: GitReadScope,
  signal?: AbortSignal,
): Promise<GitLogResult> {
  const access = await authorizeGitDirectory(query.cwd, scope, signal);
  if ("status" in access) return access;

  const { git, findRepositoryRoot } = createReadOnlyGit(scope.readOnlyGitEnvironment, signal);
  const repositoryRoot = await findRepositoryRoot(access.cwd);
  if (!repositoryRoot) {
    return { status: 200, body: { isGitRepository: false, branch: null, commits: [] } };
  }

  let branch: string | null = null;
  try {
    const rawBranch = (await git(repositoryRoot, ["rev-parse", "--abbrev-ref", "HEAD"])).trim();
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
      String(parseGitLogLimit(query.limit)),
      "--format=%H%x1f%h%x1f%P%x1f%D%x1f%s%x1f%an%x1f%ct%x1e",
    ]);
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

import { parseGitLogLimit, type GitLogCommit, type GitLogQuery, type GitLogResult } from "@pi-web-desktop/contracts/git-log";
import { shortenText } from "@pi-web-desktop/contracts/text-cut";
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
      "-z",
      "--format=%H%x00%h%x00%P%x00%D%x00%s%x00%an%x00%ae%x00%ct%x00%b",
    ]);
  } catch {
    signal?.throwIfAborted();
    return { status: 200, body: { isGitRepository: true, branch, commits: [] } };
  }

  const commits: GitLogCommit[] = [];
  // Commit text can contain line breaks and ASCII record separators. Git's -z
  // terminates each body with the same NUL used between the nine fields.
  const fields = stdout.split("\0");
  const width = 9;
  for (let i = 0; i + width <= fields.length; i += width) {
    const [hash, shortHash, parentsRaw, refsRaw, subject, author, email, tsRaw, rawBody] = fields.slice(i, i + width);
    const body = rawBody.trim();
    const authorEmail = email.trim();
    const timestamp = Number(tsRaw);
    commits.push({
      hash,
      shortHash: shortHash || hash.slice(0, 7),
      parents: parentsRaw.trim() ? parentsRaw.trim().split(/\s+/) : [],
      refs: parseLogRefs(refsRaw),
      subject,
      author,
      ...(authorEmail ? { authorEmail } : {}),
      ...(body ? { body: shortenText(body, 600) } : {}),
      timestamp: Number.isFinite(timestamp) ? timestamp : 0,
    });
  }

  return { status: 200, body: { isGitRepository: true, branch, commits } };
}

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createJiti } from "jiti";
import { readGitLog } from "@pi-web-desktop/core/git/log";
import { createHistory, git } from "../../../../../core/test/git-repository.mjs";

const base = realpathSync(mkdtempSync(join(tmpdir(), "pi-web-git-log-route-")));
const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
process.env.PI_CODING_AGENT_DIR = join(base, "agent");
mkdirSync(process.env.PI_CODING_AGENT_DIR);
test.after(() => {
  if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
  else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
  rmSync(base, { recursive: true, force: true });
});

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { GET } = await jiti.import("./history.ts");
const { allowFileRoot } = await jiti.import("../../security/file-access.ts");
const { readOnlyGitEnvironment } = await jiti.import("../../../../../core/src/git/environment.ts");
const allowed = join(base, "allowed");
mkdirSync(allowed);
allowFileRoot(allowed);

async function compare(cwd, limit) {
  const direct = await readGitLog({ cwd, limit }, {
    getAllowedRoots: async () => new Set([allowed]),
    readOnlyGitEnvironment,
  });
  const url = new URL("http://localhost/api/git/log");
  if (cwd !== undefined) url.searchParams.set("cwd", cwd);
  if (limit !== undefined) url.searchParams.set("limit", limit);
  const response = await GET(new Request(url));
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.deepEqual({ status: response.status, body: await response.json() }, direct);
  return direct;
}

test("Git history checks absolute paths, grants and symlink destinations before starting Git", async () => {
  const file = join(allowed, "file");
  const outside = join(base, "outside");
  const link = join(allowed, "link");
  writeFileSync(file, "");
  mkdirSync(outside);
  symlinkSync(outside, link, process.platform === "win32" ? "junction" : "dir");
  for (const [cwd, status, error] of [
    [undefined, 400, "cwd must be an absolute path"],
    ["relative", 400, "cwd must be an absolute path"],
    [outside, 403, "Access denied"],
    [join(outside, "missing"), 403, "Access denied"],
    [link, 403, "Access denied"],
    [join(allowed, "missing"), 404, "Directory not found"],
    [file, 400, "Not a directory"],
  ]) {
    assert.deepEqual(await compare(cwd), { status, body: { error } });
  }
});

test("a plain directory and an unborn branch have distinct Git log responses", async () => {
  const cwd = join(allowed, "empty");
  mkdirSync(cwd);
  assert.deepEqual(await compare(cwd), {
    status: 200, body: { isGitRepository: false, branch: null, commits: [] },
  });
  git(cwd, "init", "--quiet");
  assert.deepEqual(await compare(cwd), {
    status: 200, body: { isGitRepository: true, branch: null, commits: [] },
  });
});

test("Git log route and standalone reader agree on limits, merge lanes and detached HEAD", async () => {
  const cwd = join(allowed, "history");
  mkdirSync(cwd);
  createHistory(cwd);
  assert.equal(git(cwd, "rev-list", "--count", "--all"), "65");
  const history = git(cwd, "log", "--all", "--topo-order", "--format=%H").split(/\r?\n/);
  for (const [limit, count] of [[undefined, 25], ["20", 20], ["0", 1], ["60", 60], ["100", 65]]) {
    const { status, body } = await compare(cwd, limit);
    assert.equal(status, 200);
    assert.equal(body.branch, "main");
    assert.deepEqual(body.commits.map(({ hash }) => hash), history.slice(0, count));
    assert.equal(body.commits.length, count);
    assert.deepEqual(body.commits[0].parents, git(cwd, "show", "-s", "--format=%P", "HEAD").split(" "));
    assert.deepEqual(body.commits[0].parents, [history[2], history[1]]);
  }
  git(cwd, "checkout", "--quiet", "--detach", "HEAD");
  const { body } = await compare(cwd, "20");
  assert.equal(body.branch, null);
  assert.equal(body.commits[0].hash, history[0]);
});

test("Git log returns tooltip metadata and safely truncates only long bodies", async () => {
  const cwd = join(allowed, "metadata");
  mkdirSync(cwd);
  createHistory(cwd);
  const commit = (body) => git(cwd, "-c", "user.name=Graph Test", "-c", "user.email=test@example.invalid",
    "commit", "--allow-empty", "-m", "New subject", "-m", body);
  const multiline = "first\n\nsecond\x1e and \x1f separators";
  commit(multiline);
  commit("a".repeat(598) + "🐈 longer than the hover preview");
  const { body } = await compare(cwd, "3");
  assert.equal(body.commits[0].authorEmail, "test@example.invalid");
  assert.equal(body.commits[0].body, "a".repeat(598) + "…");
  assert.equal(body.commits[1].body, multiline);
  assert.equal(body.commits[2].subject, "Merge topic");
  assert.equal("body" in body.commits[2], false);
});

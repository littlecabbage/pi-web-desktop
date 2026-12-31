import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import test from "node:test";
import { readGitFileDiff, readGitStatus } from "../src/git/changes.ts";
import { git } from "./git-repository.mjs";

function fixture(t) {
  const base = mkdtempSync(join(tmpdir(), "pi-git-changes-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const cwd = join(base, "repo");
  mkdirSync(cwd);
  const roots = new Set([cwd]);
  const scope = {
    getAllowedRoots: async () => roots,
    readOnlyGitEnvironment: () => ({ PATH: process.env.PATH, GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" }),
  };
  return { base, cwd, roots, scope };
}

test("status and diff retain their distinct missing-directory responses before running Git", async (t) => {
  const { base, cwd, scope } = fixture(t);
  scope.readOnlyGitEnvironment = () => assert.fail("Git started before authorization");
  const missing = join(cwd, "absent");
  const file = join(cwd, "notes.txt");
  writeFileSync(file, "sample");
  for (const [directory, status, error] of [
    ["relative", 400, "cwd must be an absolute path"],
    [join(base, "ungranted"), 403, "Access denied"],
    [missing, 404, "Directory not found"],
    [file, 400, "Not a directory"],
  ]) {
    assert.deepEqual(await readGitStatus({ cwd: directory }, scope), { status, body: { error } });
  }
  assert.deepEqual(await readGitFileDiff({ cwd: missing, path: file }, scope), {
    status: 403, body: { error: "Access denied" },
  });
  assert.deepEqual(await readGitFileDiff({ cwd, path: "relative" }, scope), {
    status: 400, body: { error: "path must be an absolute path" },
  });
});

test("a deleted literal path is diffable only through an authorized ancestor", async (t) => {
  const { base, cwd, roots, scope } = fixture(t);
  const repo = join(base, "outside");
  const link = join(cwd, "linked");
  const folder = join(repo, "中文 [1]");
  const file = "removed file [a].txt";
  mkdirSync(folder, { recursive: true });
  git(repo, "init", "--quiet");
  writeFileSync(join(folder, file), "gone\n");
  git(repo, "add", ".");
  git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "seed");
  rmSync(folder, { recursive: true });
  symlinkSync(repo, link, process.platform === "win32" ? "junction" : "dir");
  const path = join(link, "中文 [1]", file);
  const denied = { status: 403, body: { error: "Access denied" } };
  assert.deepEqual(await readGitFileDiff({ cwd, path }, scope), denied);
  roots.add(repo);
  const result = await readGitFileDiff({ cwd, path }, scope);
  assert.equal(result.status, 200);
  assert.equal(result.body.status, "deleted");
  assert.match(result.body.patch, /-gone/);
  assert.deepEqual(await readGitFileDiff({ cwd, path: [link, "..", file].join(sep) }, scope), denied);
  roots.delete(repo);
  assert.deepEqual(await readGitFileDiff({ cwd, path }, scope), denied);
});

test("closing a Git request during root discovery starts no child", async (t) => {
  const { cwd, scope } = fixture(t);
  let children = 0;
  scope.readOnlyGitEnvironment = () => { children++; return {}; };
  for (const read of [readGitStatus, readGitFileDiff]) {
    const controller = new AbortController();
    const result = read({ cwd, path: join(cwd, "note.txt") }, scope, controller.signal);
    controller.abort();
    await assert.rejects(result, { name: "AbortError" });
  }
  assert.equal(children, 0);
});

test("cancelling a tracked diff stops Git and never reports an unsupported file", {
  skip: process.platform === "win32" && "uses a POSIX Git stand-in",
}, async (t) => {
  const { cwd, scope } = fixture(t);
  const path = join(cwd, "tracked.txt");
  const marker = join(cwd, "diff.pid");
  writeFileSync(path, "changed");
  writeFileSync(join(cwd, "git"), `#!/bin/sh
case "$*" in
  *--show-toplevel*) echo "$2" ;;
  *" status "*) printf ' M tracked.txt\\0' ;;
  *" cat-file "*) echo blob ;;
  *" diff "*) echo "$$" > "$2/diff.pid"; exec /bin/sleep 30 ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 });
  scope.readOnlyGitEnvironment = () => ({ PATH: cwd });
  const controller = new AbortController();
  t.after(() => controller.abort());
  const result = readGitFileDiff({ cwd, path }, scope, controller.signal);
  // Process startup can queue behind the full suite. The abort check below retains its own deadline.
  await t.waitFor(() => assert.ok(Number(readFileSync(marker, "utf8")) > 0), { timeout: 5000 });
  const pid = Number(readFileSync(marker, "utf8"));
  process.kill(pid, 0);
  controller.abort();
  await assert.rejects(result, { name: "AbortError" });
  await t.waitFor(() => assert.throws(() => process.kill(pid, 0), { code: "ESRCH" }));
});

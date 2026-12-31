import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { createDirectoryBrowser, DirectoryInputError } from "../src/files/directories.ts";
import { createWorktrees, WorktreeAccessError, WorktreeBranchInUseError } from "../src/git/worktrees.ts";
import { isExistingPathWithinRoots } from "../src/security/path-security.ts";
import { createHistory } from "./git-repository.mjs";

const run = promisify(execFile);

function fixture(t) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-projects-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const roots = new Set();
  const allowFileRoot = root => roots.add(root);
  const { resolveProject, workspaceWorktrees } = createWorktrees({
    host: {}, allowFileRoot, worktreeBaseSuffix: () => "-trees",
    git: async (cwd, args) => (await run("git", ["-C", cwd, ...args])).stdout.trim(),
  });
  const browser = createDirectoryBrowser(() => home);
  return {
    home, roots, workspaceWorktrees, browser,
    select: input => browser.selectDirectory(input, { allowFileRoot, resolveProject }),
  };
}

test("browsing and creating a directory grant nothing until the user selects it", async t => {
  const { home, roots, browser, select } = fixture(t);
  const folder = "工程 [one]";
  const created = await browser.createDirectory("~", folder);
  assert.equal(created, join(home, folder));
  const note = join(created, "notes.md");
  writeFileSync(note, "local");
  assert.deepEqual((await browser.browseDirectory("~")).directories, [{ name: folder, path: created }]);
  assert.equal(await browser.browseDirectory(join(home, "absent")), null);
  assert.equal(await select(join(note, "child")), null);
  await assert.rejects(select(note), DirectoryInputError);
  await assert.rejects(browser.createDirectory(home, "../outside"), DirectoryInputError);
  assert.equal(roots.size, 0);
  assert.deepEqual(await select("~/" + folder), { cwd: created, projectRoot: created });
  assert.ok(isExistingPathWithinRoots(note, roots));
  assert.ok(!isExistingPathWithinRoots(home, roots));
});

test("worktree access follows selected checkout roots and never promotes a subdirectory", async t => {
  const { home, roots, select, workspaceWorktrees } = fixture(t);
  const repo = join(home, "repo [one]");
  const child = join(repo, "lib");
  mkdirSync(child, { recursive: true });
  createHistory(repo);
  await select(child);
  assert.deepEqual((await workspaceWorktrees.list(child, roots)).worktrees, []);
  await assert.rejects(workspaceWorktrees.list(repo, roots), WorktreeAccessError);
  await assert.rejects(workspaceWorktrees.add(child, "feature/one", roots), WorktreeAccessError);
  assert.deepEqual([...roots], [child]);

  await select(repo);
  const checkout = await workspaceWorktrees.add(repo, "feature/one", roots);
  assert.equal(checkout.path, join(repo + "-trees", "feature-one"));
  assert.ok(isExistingPathWithinRoots(checkout.path, roots));
  await assert.rejects(workspaceWorktrees.add(repo, checkout.branch, roots), WorktreeBranchInUseError);
  await assert.rejects(workspaceWorktrees.remove(child, checkout.path, true, roots), WorktreeAccessError);
  assert.ok(existsSync(checkout.path));

  roots.delete(checkout.path);
  const listing = await workspaceWorktrees.list(repo, roots);
  assert.equal(listing.currentWorktreePath, repo);
  assert.ok(isExistingPathWithinRoots(checkout.path, roots));
  await workspaceWorktrees.remove(repo, checkout.path, false, roots);
  assert.equal(await workspaceWorktrees.list(checkout.path, roots), null);
  assert.equal(existsSync(checkout.path), false);
});

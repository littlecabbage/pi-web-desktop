import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readGitLog } from "@pi-web-desktop/core/git/log";
import { createHistory, git } from "../../../core/test/git-repository.mjs";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { buildGitGraphRows, describeGitRef } = await jiti.import("./git-graph.ts");

test("linear history stays on lane 0 with incoming and outgoing vertical edges", () => {
  const rows = buildGitGraphRows([
    { hash: "c3", shortHash: "c3", parents: ["c2"], refs: ["main"], subject: "third", author: "a", timestamp: 300 },
    { hash: "c2", shortHash: "c2", parents: ["c1"], refs: [], subject: "second", author: "a", timestamp: 200 },
    { hash: "c1", shortHash: "c1", parents: [], refs: [], subject: "first", author: "a", timestamp: 100 },
  ]);

  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((r) => r.lane), [0, 0, 0]);
  assert.equal(rows[0].hasIncoming, false);
  assert.equal(rows[1].hasIncoming, true);
  assert.equal(rows[2].outgoingEdges.length, 0);
});

test("merge commits open a second lane with a distinct color and reconnect to the shared base", () => {
  const rows = buildGitGraphRows([
    { hash: "m1", shortHash: "m1", parents: ["p1", "b1"], refs: ["main"], subject: "merge", author: "a", timestamp: 400 },
    { hash: "b1", shortHash: "b1", parents: ["p1"], refs: ["feat/x"], subject: "branch work", author: "a", timestamp: 300 },
    { hash: "p1", shortHash: "p1", parents: [], refs: [], subject: "base", author: "a", timestamp: 100 },
  ]);

  assert.equal(rows[0].lane, 0);
  assert.equal(rows[0].outgoingEdges.length, 2);
  assert.equal(rows[0].outgoingEdges[1].toLane, 1);
  assert.notEqual(rows[0].colorIndex, rows[1].colorIndex);
  assert.equal(rows[1].lane, 1);
  assert.equal(rows[1].passThroughLanes.length, 1);
  assert.equal(rows[1].passThroughLanes[0].lane, 0);
  assert.equal(rows[1].outgoingEdges[0].toLane, 0);
  assert.equal(rows[2].lane, 0);
});

test("parallel active branch tips receive distinct colors and converging lanes connect cleanly", () => {
  const rows = buildGitGraphRows([
    { hash: "a1", shortHash: "a1", parents: ["base"], refs: ["main"], subject: "main tip", author: "a", timestamp: 400 },
    { hash: "b1", shortHash: "b1", parents: ["base"], refs: ["feat/b"], subject: "b tip", author: "a", timestamp: 350 },
    { hash: "c1", shortHash: "c1", parents: ["base"], refs: ["feat/c"], subject: "c tip", author: "a", timestamp: 300 },
    { hash: "base", shortHash: "base", parents: [], refs: [], subject: "base", author: "a", timestamp: 100 },
  ]);

  const colors = new Set([rows[0].colorIndex, rows[1].colorIndex, rows[2].colorIndex]);
  assert.equal(colors.size, 3);
  assert.equal(rows[1].outgoingEdges[0].toLane, 0);
  assert.equal(rows[2].outgoingEdges[0].toLane, 0);
  assert.equal(rows[3].lane, 0);
});

test("merge parents sharing a common ancestor reconnect to the existing lane", () => {
  const rows = buildGitGraphRows([
    { hash: "m1", shortHash: "m1", parents: ["p1", "p2"], refs: ["main"], subject: "merge", author: "a", timestamp: 400 },
    { hash: "p1", shortHash: "p1", parents: ["root"], refs: [], subject: "p1", author: "a", timestamp: 300 },
    { hash: "p2", shortHash: "p2", parents: ["root"], refs: [], subject: "p2", author: "a", timestamp: 250 },
    { hash: "root", shortHash: "root", parents: [], refs: [], subject: "root", author: "a", timestamp: 100 },
  ]);

  assert.equal(rows[2].outgoingEdges[0].fromLane, 1);
  assert.equal(rows[2].outgoingEdges[0].toLane, 0);
  assert.equal(rows[3].lane, 0);
  assert.deepEqual(rows[3].incomingMergeLanes, []);
});

test("describeGitRef distinguishes head, branch, remote, and tag refs", () => {
  assert.deepEqual(describeGitRef("main", "main"), { raw: "main", label: "main", kind: "head" });
  assert.deepEqual(describeGitRef("feat/graph", "main"), { raw: "feat/graph", label: "feat/graph", kind: "branch" });
  assert.deepEqual(describeGitRef("origin/main", "main"), { raw: "origin/main", label: "origin/main", kind: "remote" });
  assert.deepEqual(describeGitRef("tag: v1.0.0", "main"), { raw: "tag: v1.0.0", label: "v1.0.0", kind: "tag" });
});

test("graph rows receive branch names without local or remote HEAD pointers", async t => {
  const cwd = mkdtempSync(join(tmpdir(), "pi-graph-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  createHistory(cwd);
  git(cwd, "update-ref", "refs/remotes/origin/main", "HEAD");
  git(cwd, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  const { body } = await readGitLog({ cwd, limit: "4" }, {
    getAllowedRoots: async () => new Set([cwd]),
    readOnlyGitEnvironment: () => ({ PATH: process.env.PATH, GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" }),
  });
  const rows = buildGitGraphRows(body.commits);
  assert.deepEqual(rows[0].commit.refs.toSorted(), ["main", "origin/main"]);
  assert.deepEqual(rows.at(-1).commit.refs, []);
});

test("the 65-commit fixture keeps both merge lanes at each history limit", t => {
  const cwd = mkdtempSync(join(tmpdir(), "pi-graph-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  createHistory(cwd);
  const commits = git(cwd, "log", "--all", "--topo-order", "--format=%H %P")
    .split(/\r?\n/).map(row => {
      const [hash, ...parents] = row.trim().split(" ");
      return { hash, parents };
    });
  assert.equal(commits.length, 65);
  for (const limit of [25, 20, 1, 50, 60, 65]) {
    const rows = buildGitGraphRows(commits.slice(0, limit));
    assert.equal(rows.length, limit);
    assert.deepEqual(rows[0].outgoingEdges.map(({ toLane }) => toLane), [0, 1]);
    assert.deepEqual(rows[0].commit.parents, git(cwd, "show", "-s", "--format=%P", "HEAD").split(" "));
  }
});

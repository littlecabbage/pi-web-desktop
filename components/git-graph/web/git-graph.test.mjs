import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createHistory, git } from "../../../core/test/git-repository.mjs";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { buildGitGraphRows, parseGitRefs } = await jiti.import("./git-graph.ts");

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

test("merge commits open a second lane and reconnect to the shared base", () => {
  const rows = buildGitGraphRows([
    { hash: "m1", shortHash: "m1", parents: ["p1", "b1"], refs: ["main"], subject: "merge", author: "a", timestamp: 400 },
    { hash: "b1", shortHash: "b1", parents: ["p1"], refs: ["feat/x"], subject: "branch work", author: "a", timestamp: 300 },
    { hash: "p1", shortHash: "p1", parents: [], refs: [], subject: "base", author: "a", timestamp: 100 },
  ]);

  assert.equal(rows[0].lane, 0);
  assert.equal(rows[0].outgoingEdges.length, 2);
  assert.equal(rows[0].outgoingEdges[1].toLane, 1);
  assert.equal(rows[1].lane, 1);
  assert.equal(rows[1].passThroughLanes.length, 1);
  assert.equal(rows[1].passThroughLanes[0].lane, 0);
  assert.equal(rows[1].outgoingEdges[0].toLane, 0);
  assert.equal(rows[2].lane, 0);
});

test("parseGitRefs extracts clean branch names and strips HEAD pointer", () => {
  assert.deepEqual(parseGitRefs("HEAD -> main, origin/main, origin/HEAD"), ["main", "origin/main"]);
  assert.deepEqual(parseGitRefs(""), []);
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
  for (const limit of [25, 20, 1, 60]) {
    const rows = buildGitGraphRows(commits.slice(0, limit));
    assert.equal(rows.length, limit);
    assert.deepEqual(rows[0].outgoingEdges.map(({ toLane }) => toLane), [0, 1]);
    assert.deepEqual(rows[0].commit.parents, git(cwd, "show", "-s", "--format=%P", "HEAD").split(" "));
  }
});

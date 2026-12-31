import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { inventory, testInventory } from "./inventory.mjs";
import { compareInventory, missingCases, movedCases, testMoves } from "./inventory-reporter.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const baseline = JSON.parse(readFileSync(new URL("./fixtures/p0-inventory.json", import.meta.url), "utf8"));

test("npm test selects every root test file, including new directories", () => {
  const files = testInventory(root);
  assert.deepEqual(files.selected, files.root);
  const origin = new Map();
  const omitted = [];
  for (const [before, after] of Object.entries(testMoves)) {
    assert.ok(!files.root.includes(before), before);
    // A component may be physically absent from a core-only source distribution.
    // If its directory exists, its entire original test set remains mandatory.
    if (after.startsWith("components/") && !existsSync(new URL("../" + after.split("/").slice(0, 2).join("/"), import.meta.url))) {
      omitted.push(before.split("/")[0]);
      continue;
    }
    assert.ok(files.selected.includes(after), after);
    assert.ok(!origin.has(after), after);
    origin.set(after, before);
  }
  const originalDirs = files.selected.map(file => (origin.get(file) ?? file).split("/")[0]);
  for (const [directory, count] of Object.entries(baseline.tests.byDirectory)) {
    assert.ok(originalDirs.concat(omitted).filter(dir => dir === directory).length >= count, `${directory}/ had ${count} test files in P0`);
  }
  for (const file of baseline.tests.independent) assert.ok(files.independent.includes(file), file);
});

test("the P0 API, separate PWA response and public resource URLs are still present", async () => {
  const current = await inventory(root, baseline.commit);
  assert.equal(Object.keys(baseline.api).length, 77);
  assert.equal(Object.values(baseline.api).flatMap(methods => methods.split(" ")).length, 108);
  for (const [path, methods] of Object.entries(baseline.api)) assert.equal(current.api[path], methods, path);
  assert.deepEqual(current.manifest, baseline.manifest);
  for (const url of baseline.resources) assert.ok(current.resources.includes(url), url);
});

test("case comparison catches omitted duplicates, moves and newly skipped tests while allowing additions", () => {
  const item = { file: "app/sample.test.mjs", name: "sample", outcome: "pass" };
  const [before, after] = Object.entries(testMoves)[0];
  assert.deepEqual(movedCases([item, { ...item, file: before }]), [item, { ...item, file: after }]);
  const other = { ...item, file: "lib/sample.test.mjs" };
  const skipped = { ...item, outcome: "skip" };
  assert.deepEqual(missingCases([item, item], [item]), [item]);
  assert.deepEqual(missingCases([item], [other]), [item]);
  assert.deepEqual(missingCases([item], [skipped]), [item]);
  assert.deepEqual(missingCases([item, skipped], [item, item, other]), []);
  assert.deepEqual(missingCases([item, skipped], [item]), [skipped]);
});

test("retiring a framework check requires passing replacement cases and cannot hide another loss", () => {
  const old = { file: "lib/file-tracing.test.mjs", name: "no server source makes next build trace the whole project", outcome: "pass" };
  const { replacements } = compareInventory([old], []);
  assert.ok(replacements.length > 0);
  assert.deepEqual(compareInventory([old], replacements), { retired: 1, missing: [], replacements: [] });
  assert.deepEqual(compareInventory([old], replacements.map(item => ({ ...item, outcome: "skip" }))).replacements, replacements);
  assert.equal(compareInventory([old, old, { ...old, name: "another test" }], replacements).missing.length, 2);
});

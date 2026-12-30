import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "js-yaml";

const workflow = load(readFileSync(new URL("../.github/workflows/publish.yml", import.meta.url), "utf8"));
const script = fileURLToPath(new URL("./desktop-targets.mjs", import.meta.url));

function targets(target) {
  const json = execFileSync(process.execPath, [script, target], { encoding: "utf8", stdio: "pipe" });
  return JSON.parse(json).include.map(({ os, arch, runner }) => {
    assert.equal(runner, os === "macos" ? "macos-15" : "windows-latest");
    return `${os}-${arch}`;
  });
}

test("tag pushes, packaging PRs and the manual default build the two primary desktops", () => {
  const defaults = ["macos-arm64", "windows-x64"];
  assert.deepEqual(targets(""), defaults);
  assert.deepEqual(targets(workflow.on.workflow_dispatch.inputs.target.default), defaults);
});

test("manual choices build only the requested architecture or all four", () => {
  const choices = workflow.on.workflow_dispatch.inputs.target.options;
  const all = ["macos-arm64", "macos-x64", "windows-arm64", "windows-x64"];
  assert.deepEqual([...choices].sort(), ["all", "default", ...all]);
  for (const target of all) assert.deepEqual(targets(target), [target]);
  assert.deepEqual(targets("all").sort(), all);
  assert.throws(() => targets("linux-x64"), /Unknown desktop target/);
});

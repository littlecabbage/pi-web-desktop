import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { dirname, relative, resolve } from "node:path";
import test from "node:test";
import { preProcessFile } from "typescript";

test("Core only imports its own sources, Node and browser-safe contracts", () => {
  const contracts = resolve(import.meta.dirname, "../../packages/contracts/src");
  const core = resolve(import.meta.dirname, "../src");
  for (const root of [core, contracts]) {
    for (const file of globSync("**/*.ts", { cwd: root })) {
      const path = resolve(root, file);
      const { importedFiles } = preProcessFile(readFileSync(path, "utf8"), true, true);
      for (const { fileName: source } of importedFiles) {
        if (root === core && (isBuiltin(source) || source.startsWith("@pi-web-desktop/contracts/"))) continue;
        const local = source.startsWith(".") && !relative(root, resolve(dirname(path), source)).startsWith("..");
        assert.ok(local, `${path} imports ${source}`);
      }
    }
  }
});

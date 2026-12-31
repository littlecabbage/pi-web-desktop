import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { dirname, relative, resolve } from "node:path";
import test from "node:test";
import { preProcessFile } from "typescript";

test("the pi runtime imports only local sources, Node and declared dependencies without a web host", () => {
  const root = resolve(import.meta.dirname, "../src");
  const { dependencies } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  for (const file of globSync("**/*.ts", { cwd: root })) {
    const path = resolve(root, file);
    const { importedFiles } = preProcessFile(readFileSync(path, "utf8"), true, true);
    for (const { fileName: source } of importedFiles) {
      if (isBuiltin(source)) continue;
      const local = source.startsWith(".") && !relative(root, resolve(dirname(path), source)).startsWith("..");
      const external = Object.keys(dependencies).some(name => source === name || source.startsWith(name + "/"));
      assert.ok(local || external, file + " imports " + source);
    }
  }
});

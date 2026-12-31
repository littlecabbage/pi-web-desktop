import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { preProcessFile } from "typescript";

test("local navigation, settings, server and storage have no remote component dependency", () => {
  const root = resolve(import.meta.dirname, "..");
  for (const file of globSync("{app,apps/web/src,lib,core/src,packages,features}/**/*.{ts,tsx}", { cwd: root })) {
    if (file.endsWith("manifest.generated.ts")) continue;
    const { importedFiles } = preProcessFile(readFileSync(resolve(root, file), "utf8"), true, true);
    for (const { fileName } of importedFiles) {
      assert.doesNotMatch(fileName, /(?:^|\/)(?:remote-machines|features\/machines)(?:\/|$)/, file);
    }
  }
});

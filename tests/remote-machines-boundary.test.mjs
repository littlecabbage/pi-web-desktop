import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import test from "node:test";
import { preProcessFile } from "typescript";

test("local navigation, settings, server and storage have no remote component dependency", () => {
  const root = resolve(import.meta.dirname, "..");
  const files = globSync("{apps/server/src,apps/web/src,runtime/pi/src,core/src,packages/*/src}/**/*.{ts,tsx}", { cwd: root })
    .map(file => file.split(sep).join("/"));
  for (const entry of ["apps/server/src/create-app.ts", "apps/web/src/app/AppShell.tsx"]) {
    assert.ok(files.includes(entry), entry);
  }
  for (const file of files) {
    if (file.endsWith("manifest.generated.ts")) continue;
    const { importedFiles } = preProcessFile(readFileSync(resolve(root, file), "utf8"), true, true);
    for (const { fileName } of importedFiles) {
      assert.doesNotMatch(fileName, /(?:^|\/)(?:remote-machines|features\/machines)(?:\/|$)/, file);
    }
  }
});

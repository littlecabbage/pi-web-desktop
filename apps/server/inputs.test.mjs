import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import pkg from "../../package.json" with { type: "json" };

test("the server bundle has no inputs from UI, desktop, deployment or developer worktrees", async () => {
  const { metafile } = await build({
    entryPoints: ["apps/server/src/main.ts"], platform: "node", format: "esm", target: "node22.19",
    bundle: true, write: false, metafile: true, external: Object.keys(pkg.dependencies),
  });
  const files = Object.keys(metafile.inputs);
  assert.ok(files.includes("apps/server/src/routes/index.ts"));
  assert.deepEqual(files.filter(name => /^(?:\.\.|\.worktrees|apps\/(?:desktop|web)|demo|site|public|tests)\//.test(name)), []);
  assert.deepEqual(files.filter(name => /\/(?:test|web)\/|\.test\./.test(name)), []);
});

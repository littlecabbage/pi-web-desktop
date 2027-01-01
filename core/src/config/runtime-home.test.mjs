import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("Next file tracing leaves the build user's home out of the server bundle", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "pi-web-trace-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = join(root, "home");
  await mkdir(home);
  await writeFile(join(home, "private.txt"), "private");
  const key = process.platform === "win32" ? "USERPROFILE" : "HOME";
  const previous = process.env[key];
  t.after(() => {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  });
  process.env[key] = home;
  assert.equal(homedir(), home);

  const { metafile, outputFiles } = await build({
    entryPoints: ["apps/server/src/services/files/directory-browser.ts"], platform: "node", bundle: true,
    metafile: true, write: false, external: ["@earendil-works/*"],
  });
  const inputs = Object.keys(metafile.inputs);
  assert.ok(inputs.includes("core/src/config/runtime-home.ts"));
  assert.ok(inputs.includes("core/src/files/directories.ts"));
  assert.ok(!inputs.some(file => file.includes(home)));
  assert.ok(!outputFiles.some(file => file.text.includes(home)));
});

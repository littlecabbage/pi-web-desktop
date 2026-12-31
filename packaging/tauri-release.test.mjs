import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("CI stamps just the desktop crate in the manifest and lockfile", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pi-web-desktop-version-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "src-tauri"));
  const paths = ["src-tauri/Cargo.toml", "src-tauri/Cargo.lock"];
  for (const path of ["ci-version.mjs", ...paths]) {
    copyFileSync(new URL("../apps/desktop/" + path, import.meta.url), join(dir, path));
  }
  const read = () => paths.map((path) => readFileSync(join(dir, path), "utf8"));
  const original = read();
  const run = (version) => spawnSync(process.execPath, ["ci-version.mjs", version], { cwd: dir, encoding: "utf8" });
  assert.notEqual(run("v1.0.1-beta").status, 0);
  assert.deepEqual(read(), original);
  for (const version of ["0.26.1", "0.26.1678", "0.26.1678"]) {
    const result = run(version);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(read(), original.map((s) => s.replace(
      /name = "pi-web-desktop"\nversion = "[^"]+"/,
      'name = "pi-web-desktop"\nversion = "' + version + '"',
    )));
  }
});

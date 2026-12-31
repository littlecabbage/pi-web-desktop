import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("resolves config paths without CommonJS globals", t => {
  const cwd = mkdtempSync(join(tmpdir(), "server entry-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const output = join(cwd, "service");
  const run = spawnSync(process.execPath, [join(import.meta.dirname, "build.mjs"), output], { cwd, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(readdirSync(output).sort(), ["package.json", "server.mjs"]);
  const pkg = JSON.parse(readFileSync(join(output, "package.json")));
  assert.ok(pkg.dependencies["node-pty"]);
  assert.ok(pkg.dependencies["@earendil-works/pi-coding-agent"]);
  assert.equal(pkg.dependencies["vite"], undefined);
});

import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { assemble } from "./assemble-cli.mjs";

function fixture(t) {
  const base = mkdtempSync(join(tmpdir(), "pi-package-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const source = join(base, "source");
  const destination = join(base, "staged");
  const root = join(import.meta.dirname, "..");
  for (const path of ["bin", "README.md", "LICENSE", "package.json", "apps/cli/package.json"]) {
    cpSync(join(root, path), join(source, path), { recursive: true });
  }
  for (const app of ["web", "server", "cli"]) mkdirSync(join(source, "apps", app, "dist"), { recursive: true });
  const pkg = JSON.parse(readFileSync(join(source, "package.json")));
  const server = { version: pkg.version, dependencies: Object.fromEntries(
    ["node-pty", "@earendil-works/pi-coding-agent"].map(key => [key, pkg.dependencies[key]]),
  ) };
  const save = () => writeFileSync(join(source, "apps/server/dist/package.json"), JSON.stringify(server));
  save();
  for (const path of ["apps/web/dist/index.html", "apps/server/dist/server.mjs", "apps/cli/dist/main.mjs"]) {
    writeFileSync(join(source, path), "fixture");
  }
  return { source, destination, server, save, run: () => assemble(source, destination) };
}

test("the package carries only generated entry points, one SDK, the terminal and the CLI runtime", t => {
  const { source, destination, run } = fixture(t);
  writeFileSync(join(source, ".env"), "local");
  run();
  const pkg = JSON.parse(readFileSync(join(destination, "package.json")));
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ["@earendil-works/pi-coding-agent", "node-pty", "proper-lockfile"]);
  assert.equal(pkg.scripts.postinstall, "node bin/prepare-terminal.js");
  assert.match(pkg.piWebDesktopBuild, /^[0-9a-f]{64}$/);
  for (const path of [".env", "node_modules", "apps/web/src", "apps/server/dist/package.json"]) {
    assert.equal(existsSync(join(destination, path)), false);
  }
});

test("a partial web build cannot be distributed as a CLI", t => {
  const { source, run } = fixture(t);
  rmSync(join(source, "apps/web/dist/index.html"));
  assert.throws(run, /index\.html/);
});

test("staging refuses reused output directories", t => {
  const { run } = fixture(t);
  run();
  assert.throws(run, /empty/);
});

test("an SDK version different from the root cannot enter the package", t => {
  const { server, save, run } = fixture(t);
  server.dependencies["@earendil-works/pi-coding-agent"] = "0.0.0";
  save();
  assert.throws(run, /Unexpected runtime dependency/);
});

test("release tooling rejects divergent service and package versions", t => {
  const { server, save, run } = fixture(t);
  server.version = "other";
  save();
  assert.throws(run, /version/);
});

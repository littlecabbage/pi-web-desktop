import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import runtime from "../../bin/windows-runtime.js";
import rotation from "../../bin/rotate-preview-secrets.js";

const { PRERENDER_MANIFEST, PREVIEW_PROPS, rotatePreviewSecrets } = rotation;
const read = (dir, name) => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));

function install(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pi desktop-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, "node_modules", "@littlecabbage", "pi-web-desktop");
  const next = path.join(source, ".next");
  const profile = path.join(root, "用户");
  for (const name of [".next/server", ".next/cache", "public", "node_modules"]) {
    fs.mkdirSync(path.join(source, name), { recursive: true });
  }
  const original = { previewModeId: "one", previewModeSigningKey: "two", previewModeEncryptionKey: "three" };
  for (const name of ["package.json", "next.config.mjs", ".next/BUILD_ID", "public/logo", "node_modules/inner", "../../outer"]) {
    fs.writeFileSync(path.join(source, name), name);
  }
  fs.writeFileSync(path.join(next, PRERENDER_MANIFEST), JSON.stringify({ preview: original, routes: {} }));
  fs.writeFileSync(path.join(next, PREVIEW_PROPS), JSON.stringify(original));
  return { source, next, profile, original };
}

test("each desktop launch rotates both manifests in a new project and leaves the install intact", (t) => {
  const { source, next, profile, original } = install(t);
  const launches = [];
  for (let i = 0; i < 2; i++) {
    const app = runtime.stageWindowsProject(source, profile);
    const target = path.join(app, ".next");
    for (const file of [PRERENDER_MANIFEST, PREVIEW_PROPS, "cache"]) {
      assert.ok(!fs.existsSync(path.join(target, file)));
    }
    for (const [file, data] of [["public/logo", "public/logo"], ["node_modules/inner", "node_modules/inner"],
      ["../node_modules/outer", "../../outer"], [".next/BUILD_ID", ".next/BUILD_ID"]]) {
      assert.equal(fs.readFileSync(path.join(app, file), "utf8"), data);
    }
    assert.deepEqual(rotatePreviewSecrets(next, target), { ok: true });
    const secrets = read(target, PREVIEW_PROPS);
    assert.deepEqual(read(target, PRERENDER_MANIFEST), { preview: secrets, routes: {} });
    assert.deepEqual(read(next, PREVIEW_PROPS), original);
    assert.deepEqual(read(next, PRERENDER_MANIFEST).preview, original);
    for (const name of Object.keys(original)) assert.notEqual(secrets[name], original[name]);
    launches.push({ secrets, target });
  }
  assert.notEqual(launches[0].target, launches[1].target);
  assert.notDeepEqual(launches[0].secrets, launches[1].secrets);
  assert.deepEqual(read(launches[0].target, PREVIEW_PROPS), launches[0].secrets);
});

test("a new launch cleans only stale projects without following junctions or modifying installation data", (t) => {
  const { source, profile } = install(t);
  const child = spawnSync(process.execPath, ["-e", `
    const runtime = require("./bin/windows-runtime.js");
    process.stdout.write(runtime.stageWindowsProject(process.argv[1], process.argv[2]));
  `, source, profile], { encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr);
  const old = path.dirname(child.stdout);
  const other = path.join(path.dirname(old), "other");
  fs.mkdirSync(other);
  runtime.stageWindowsProject(source, profile);
  assert.equal(fs.existsSync(old), false);
  assert.ok(fs.existsSync(other));
  assert.equal(fs.readFileSync(path.join(source, "public/logo"), "utf8"), "public/logo");
  assert.equal(fs.readFileSync(path.join(source, "../../outer"), "utf8"), "../../outer");
});

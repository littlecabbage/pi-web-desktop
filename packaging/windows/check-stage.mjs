// Inspect both targets without ever running an arm64 binary on the x64 builder.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function checkPe(bytes, arch, file, gui = false) {
  assert.equal(bytes.toString("ascii", 0, 2), "MZ", file);
  const pe = bytes.readUInt32LE(0x3c);
  assert.equal(bytes.readUInt32LE(pe), 0x4550, file);
  assert.equal(bytes.readUInt16LE(pe + 4), { x64: 0x8664, arm64: 0xaa64 }[arch], `${file}: expected ${arch}`);
  // The optional header starts after the PE signature and 20-byte COFF header.
  if (gui) assert.equal(bytes.readUInt16LE(pe + 24 + 68), 2, `${file}: expected Windows GUI subsystem`);
}

// Even rebuilds of the same nightly on the same architecture must not reuse
// a previous runtime cache. Keep this component short and Windows-safe.
export function payloadId(version, arch) {
  return `${version}-${arch}-${randomBytes(12).toString("hex")}`;
}

function checkStage(stage, arch, version) {
  const payload = join(stage, "payload");
  const mods = join(payload, "app/node_modules");
  const name = "@littlecabbage/pi-web-desktop";
  const app = join(mods, name);
  const pkg = JSON.parse(readFileSync(join(app, "package.json"), "utf8"));
  assert.equal(pkg.name, name);
  assert.equal(pkg.version, version);
  assert.equal(pkg.bin["pi-web-desktop"], "bin/pi-web.js");
  for (const file of [join(stage, "bootstrap.cjs"), join(payload, "exit-with-app.cjs"),
    join(app, "bin/pi-web.js"), join(app, "apps/cli/dist/main.mjs"),
    join(app, "apps/server/dist/server.mjs"), join(app, "apps/web/dist/index.html")]) {
    const info = statSync(file);
    assert.ok(info.isFile() && info.size > 0, file);
  }
  const exe = join(stage, "Pi Web Desktop.exe");
  for (const file of [exe, join(payload, "node/node.exe"),
    join(mods, `node-pty/prebuilds/win32-${arch}/conpty.node`),
    join(mods, `@earendil-works/pi-tui/native/win32/prebuilds/win32-${arch}/win32-platform.node`)]) {
    checkPe(readFileSync(file), arch, file, file === exe);
  }
}

function checkPortable(stage, arch, version) {
  assert.deepEqual(readdirSync(stage).sort(), ["Pi Web Desktop.exe", "bootstrap.cjs", "payload"]);
  const id = readFileSync(join(stage, "payload/payload-id"), "utf8").trim();
  const prefix = `${version}-${arch}-`;
  assert.ok(id.startsWith(prefix) && /^[a-f0-9]{24}$/.test(id.slice(prefix.length)), "Invalid portable payload-id");
}

function prepareStage(stage, arch, version) {
  const payload = join(stage, "payload");
  writeFileSync(join(payload, "payload-id"), payloadId(version, arch) + "\n");

  // Measure UTF-16 code units, not Git Bash bytes. Setup checks the actual
  // destination (including the user's profile) before replacing any files.
  const paths = readdirSync(payload, { recursive: true });
  const longest = paths.reduce((a, b) => a.length > b.length ? a : b);
  console.log(join("payload", longest).length);
}

if (import.meta.main) {
  const [, , stage, arch, version, mode] = process.argv;
  assert.ok(mode === undefined || mode === "--portable");
  checkStage(stage, arch, version);
  if (mode === "--portable") checkPortable(stage, arch, version);
  else prepareStage(stage, arch, version);
}

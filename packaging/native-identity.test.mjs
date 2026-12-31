import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import pkg from "../package.json" with { type: "json" };

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("the native window and its launcher agree with the installed package", () => {
  const id = pkg.name.split("/")[1];
  const config = JSON.parse(read("apps/desktop/src-tauri/tauri.conf.json"));
  assert.equal(config.identifier, "io.github.littlecabbage." + id);
  assert.equal(config.productName, "Pi Web Desktop");
  assert.ok(read("apps/desktop/src-tauri/Cargo.toml").includes(`name = "${id}"`));
  const root = `app/node_modules/${pkg.name}/`;
  assert.ok(read("apps/desktop/src-tauri/src/server.rs").includes(root + pkg.bin[id]));
  assert.ok(read("apps/desktop/smoke.mjs").includes(root + "bin/run-records.js"));
});

test("the native host owns its window and suppresses browser launch on both systems", () => {
  const server = read("apps/desktop/src-tauri/src/server.rs");
  assert.match(server, /"--hostname",\s*"127\.0\.0\.1"/);
  assert.match(server, /"--no-open"/);
  assert.match(read("apps/desktop/src-tauri/src/main.rs"), /WebviewWindowBuilder::new/);
  assert.match(read("apps/desktop/bootstrap.cjs"), /PI_DESKTOP_READY=/);
});

test("macOS validates the binary and the bundled runtime before distributing a disk image", () => {
  const source = read("apps/desktop/build-macos.sh") + "\n" + read("apps/desktop/package-macos.sh");
  assert.match(source, /hdiutil create/);
  assert.match(source, /hdiutil attach/);
  assert.match(source, /hdiutil detach/);
  assert.match(source, /codesign --verify/);
  assert.match(source, /lipo .*MacOS.* -verify_arch arm64/);
  assert.match(source, /lipo .*node\/bin\/node.* -verify_arch arm64/);
});

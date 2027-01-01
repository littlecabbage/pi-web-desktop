import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { APP_NAME, ISSUES_URL, REPOSITORY, REPO_URL } from "./brand.ts";

const json = (file) => JSON.parse(readFileSync(new URL("../../../" + file, import.meta.url), "utf8"));

test("the desktop, repository, CLI and npm package agree on the product name", () => {
  const pkg = json("package.json");
  const lock = json("package-lock.json");
  assert.equal(APP_NAME, "Pi Web Desktop");
  assert.equal(REPOSITORY, "littlecabbage/pi-web-desktop");
  assert.equal(pkg.name, "@littlecabbage/pi-web-desktop");
  assert.equal(pkg.homepage, REPO_URL);
  assert.equal(pkg.bugs.url, ISSUES_URL);
  assert.equal(pkg.repository.url, "git+" + REPO_URL + ".git");
  assert.deepEqual(pkg.bin, { "pi-web-desktop": "bin/pi-web.js" });
  for (const root of [lock, lock.packages[""]]) {
    assert.equal(root.name, pkg.name);
    assert.equal(root.version, pkg.version);
  }
  assert.deepEqual(lock.packages[""].bin, pkg.bin);
  const desktop = json("apps/desktop/src-tauri/tauri.conf.json");
  assert.equal(desktop.productName, APP_NAME);
  assert.equal(desktop.identifier, "io.github.littlecabbage.pi-web-desktop");
});

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { previousName } from "../bin/legacy-identifiers.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const name = "pi-web-desktop";
const metadata = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

test("the repository, npm package and executable share the public name", () => {
  assert.equal(metadata.name, "@littlecabbage/" + name);
  assert.deepEqual(metadata.bin, { [name]: "bin/pi-web.js" });
  assert.equal(metadata.homepage, "https://github.com/littlecabbage/" + name);
});

function* files(dir) {
  for (const file of readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".next", ".git", "target", "dist", "out", "gen"].includes(file.name)) continue;
    const path = join(dir, file.name);
    if (file.isDirectory()) yield* files(path);
    else if (file.isFile() && /\.(?:md|ya?ml|html|js|mjs|cjs|rs|toml|sh|iss|ps1|json)$/.test(path)) yield path;
  }
}

test("install guides, downloads, launchers and release notes use the same spelling", () => {
  const surfaces = ["README.md", "AGENTS.md", "LICENSE", "Dockerfile", "compose.yaml", ".env.example"]
    .map((file) => join(root, file));
  for (const dir of ["docs", "site", ".github", "apps/desktop", "packaging", "bin"]) {
    surfaces.push(...files(join(root, dir)));
  }
  const old = new RegExp("\\b" + previousName.replace("-", "[-_ ]?") + "(?:\\b|_)", "i");
  const bad = [];
  for (const path of surfaces) {
    if (path === join(root, "bin/legacy-identifiers.mjs")) continue;
    const content = readFileSync(path, "utf8");
    if (old.test(content)) bad.push(relative(root, path));
  }
  assert.deepEqual(bad, [], "Use Pi Web Desktop, pi-web-desktop and PI_WEB_DESKTOP_* on public surfaces");
});

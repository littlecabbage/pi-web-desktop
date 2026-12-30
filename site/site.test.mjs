import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// The home page is static files with no build, so nothing else notices a
// download link to a zip the release no longer has, an asset that is not
// there, or a line left untranslated.
const siteDir = dirname(fileURLToPath(import.meta.url));
const root = join(siteDir, "..");
const html = readFileSync(join(siteDir, "index.html"), "utf8");
const script = readFileSync(join(siteDir, "main.js"), "utf8");

const ZIP = /Pi-Web-((?:macos|windows)-[a-z0-9]+)\.zip/g;
const zipsIn = (text) => new Set([...text.matchAll(ZIP)].map(([, zip]) => zip));

test("the page offers exactly the zips the release workflow attaches to a release", () => {
  const released = zipsIn(readFileSync(join(root, ".github/workflows/publish.yml"), "utf8"));
  assert.deepEqual([...released].sort(), ["macos-arm64", "windows-x64"]);
  assert.deepEqual([...zipsIn(html)].sort(), [...released].sort());
  for (const [, zip, href] of html.matchAll(/data-zip="([^"]+)" href="([^"]+)"/g)) {
    assert.equal(href, `https://github.com/agegr/pi-web/releases/latest/download/Pi-Web-${zip}.zip`);
  }
});

test("every local file the page links to exists", () => {
  const missing = [];
  for (const [, ref] of html.matchAll(/(?:href|src|srcset)="([^"#][^"]*)"/g)) {
    if (/^[a-z]+:/i.test(ref) || ref === "./") continue;
    // The workflow puts the demo's build beside the page.
    if (ref === "demo/" || ref.startsWith("demo/?")) continue;
    if (!existsSync(join(siteDir, ref))) missing.push(ref);
  }
  assert.deepEqual(missing, []);
});

test("every line of the page has a Chinese translation", () => {
  const zhBlock = script.slice(script.indexOf("  zh: {"), script.indexOf("\n  },\n};"));
  const translated = new Set([...zhBlock.matchAll(/^\s+"?([\w.]+)"?:/gm)].map(([, key]) => key));
  const keys = [...html.matchAll(/data-i18n(?:-html)?="([^"]+)"/g)].map(([, key]) => key);
  assert.ok(keys.length > 20);
  assert.deepEqual(keys.filter((key) => !translated.has(key)), []);
});

test("the page loads the scene bundle the workflow builds and puts beside it", () => {
  const workflow = readFileSync(join(root, ".github/workflows/site-pages.yml"), "utf8");
  assert.match(script, /import\("\.\/scene\.mjs"\)/);
  assert.match(workflow, /cp site\/scene\/dist\/scene\.mjs _site\/scene\.mjs/);
});

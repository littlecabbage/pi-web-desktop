import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const siteDir = dirname(fileURLToPath(import.meta.url));
const read = (path) => readFileSync(join(siteDir, "..", path), "utf8");
const html = read("site/index.html");
const script = read("site/main.js");
const repo = "littlecabbage/pi-web-desktop";
const base = `https://github.com/${repo}/releases/latest/download/`;
const tarball = "pi-wb-desktop.tgz";
const zips = [...html.matchAll(/data-zip="([^"]+)" href="([^"]+)"/g)];
const files = [tarball, ...["Pi-Web-Desktop-macos", "Pi-WB-Menu-macos", "Pi-Web-Desktop-windows"].flatMap((edition) =>
  ["arm64", "x64"].map((arch) => `${edition}-${arch}.zip`))];

test("the install cards and all guides agree on the seven release assets", () => {
  assert.equal(zips.length, 6);
  for (const [, key, href] of zips) {
    const edition = key.startsWith("menu-") ? key.replace("menu-", "Pi-WB-Menu-") : `Pi-Web-Desktop-${key}`;
    assert.equal(href, `${base}${edition}.zip`);
  }
  assert.ok(html.includes(`data-copy="npx ${base}${tarball}"`));
  assert.ok(script.includes(`npm install -g ${base}${tarball}`));
  const guides = ["README.md", "docs/README.zh-CN.md", "docs/README.ja.md", "docs/README.ru.md", "site/index.html"];
  for (const path of guides) {
    const content = read(path);
    const links = [...content.matchAll(/https:\/\/github\.com\/[^\s"<)]+\/releases\/latest\/download\/[\w.-]+/g)];
    assert.deepEqual(new Set(links.map(([url]) => url)), new Set(files.map((file) => base + file)), path);
  }
  const checklist = read("docs/release.md");
  for (const file of files) {
    assert.ok(checklist.includes(`\`${file}\``), file);
    if (file === tarball) continue;
    const os = file.includes("macos") ? "macos" : "windows";
    for (const locale of ["", ".zh-CN"]) assert.ok(read(`docs/${os}-app${locale}.md`).includes(base + file), file);
  }
});

// Run the actual static script with a local release fixture, never the network.
async function page(latest, userAgent = "Macintosh") {
  const nodes = new Map();
  function element(key) {
    if (!nodes.has(key)) nodes.set(key, { hidden: true, classList: { add() {}, toggle() {} }, addEventListener() {}, replaceChildren() {} });
    return nodes.get(key);
  }
  const links = zips.map(([, key, href]) => Object.assign(element(`[data-zip="${key}"]`), { href }));
  const groups = { "[data-zip]": links, "[data-release-only]": [element("downloads")] };
  element("#primary-download").href = "#install";
  element("#release-notice").hidden = false;
  let requested;
  runInNewContext(script, {
    document: { documentElement: {}, querySelector: element, querySelectorAll: (key) => groups[key] ?? [], createElement: () => ({}) },
    navigator: { userAgent, language: "en" }, scrollY: 0, addEventListener() {},
    fetch: async (url) => { requested = url; return { ok: !!latest, json: async () => latest }; },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(requested, `https://api.github.com/repos/${repo}/releases/latest`);
  return element;
}

const release = { tag_name: "v0.26.0", assets: files.map((name) => ({ name })) };

test("unpublished, draft, prerelease and incomplete releases never enable downloads", async () => {
  assert.match(html, /id="primary-download" href="#install"/);
  assert.equal(html.match(/data-release-only hidden/g)?.length, 5);
  for (const candidate of [null, { ...release, draft: true }, { ...release, prerelease: true },
    ...files.map((file) => ({ ...release, assets: release.assets.filter(({ name }) => name !== file) }))]) {
    const get = await page(candidate);
    assert.equal(get("#primary-download").href, "#install");
    assert.equal(get("#release-notice").hidden, false);
    assert.equal(get("downloads").hidden, true);
  }
});

test("a complete public release promotes Desktop, never Menu; phones keep the list", async () => {
  for (const [ua, key] of [["Macintosh", "macos-arm64"], ["Windows", "windows-x64"], ["Windows ARM64", "windows-arm64"], ["iPhone", null]]) {
    const get = await page(release, ua);
    assert.equal(get("downloads").hidden, false);
    assert.equal(get("#release-notice").hidden, true);
    assert.equal(get("#primary-download").href, key ? `${base}Pi-Web-Desktop-${key}.zip` : "#install");
  }
});

test("the site uses local assets and current guides, with no old demo entry point", () => {
  assert.doesNotMatch(html + script, /demo\/|iframe|dev-zengzihui/i);
  for (const [name] of (html + script).matchAll(/littlecabbage\/[\w.-]+/gi)) assert.equal(name, repo);
  for (const [, ref] of html.matchAll(/(?:href|src|srcset|data-href-zh)="([^"#][^"]*)"/g)) {
    if (ref.startsWith(`https://github.com/${repo}/blob/main/`)) assert.ok(existsSync(join(siteDir, "..", ref.split("/blob/main/")[1])), ref);
    if (!/^[a-z]+:/i.test(ref)) assert.ok(existsSync(join(siteDir, ref)), ref);
  }
});

test("the English and Chinese pages name the standalone and menu apps separately", () => {
  assert.match(html, /<title>Pi Web Desktop:/);
  assert.match(script, /"meta.title": "Pi Web Desktop：/);
  for (const content of [html, script]) {
    for (const app of ["Pi Web Desktop.app", "Pi Web Desktop.exe", "Pi WB Menu.app"]) assert.ok(content.includes(app), app);
  }
});

test("every line of the page has a Chinese translation", () => {
  const zhBlock = script.slice(script.indexOf("  zh: {"), script.indexOf("\n  },\n};"));
  const translated = new Set([...zhBlock.matchAll(/^\s+"?([\w.]+)"?:/gm)].map(([, key]) => key));
  const keys = [...html.matchAll(/data-i18n(?:-html)?="([^"]+)"/g)].map(([, key]) => key);
  assert.ok(keys.length > 20);
  assert.deepEqual(keys.filter((key) => !translated.has(key)), []);
});

test("the page loads the scene bundle the workflow builds and puts beside it", () => {
  assert.match(script, /import\("\.\/scene\.mjs"\)/);
  assert.match(read(".github/workflows/site-pages.yml"), /cp site\/scene\/dist\/scene\.mjs _site\/scene\.mjs/);
});

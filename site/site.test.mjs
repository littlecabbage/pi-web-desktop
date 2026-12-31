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
const tarball = "pi-web-desktop.tgz";
const installers = {
  "macos-arm64": "Pi-Web-Desktop-macos-arm64.dmg",
  "windows-x64": "Pi-Web-Desktop-windows-x64-Setup.exe",
  "windows-arm64": "Pi-Web-Desktop-windows-arm64-Setup.exe",
};
const files = [tarball, ...Object.values(installers)];
const zips = ["x64", "arm64"].map((arch) => `Pi-Web-Desktop-windows-${arch}-Portable.zip`);
const portable = [...html.matchAll(/data-portable href="([^"]+)"/g)];
const cards = [...html.matchAll(/data-installer="([^"]+)" href="([^"]+)"/g)];
const guides = ["README.md", "docs/README.zh-CN.md", "docs/README.ja.md", "docs/README.ru.md"];

function checkDownloads(path, expected) {
  const links = read(path).match(/https:\/\/github\.com\/[^\s"<)]+\/releases\/(?:latest\/download|download\/[^/]+)\/[\w.-]+/g) ?? [];
  assert.deepEqual(new Set(links), new Set(expected.map((file) => base + file)), path);
}

test("install cards, localized guides and release checklist agree on installers and optional portable packages", () => {
  assert.equal(cards.length, 3);
  for (const [, key, href] of cards) assert.equal(href, base + installers[key], key);
  assert.ok(html.includes(`data-copy="npx ${base}${tarball}"`));
  for (const content of [html, script]) assert.ok(content.includes(`npm install -g ${base}${tarball}`));
  for (const path of guides) checkDownloads(path, files);
  assert.deepEqual(portable.map(([, url]) => url), zips.map((file) => base + file));
  checkDownloads("site/index.html", [...files, ...zips]);
  for (const os of ["macos", "windows"]) {
    const expected = files.filter((file) => file.includes(`-${os}-`));
    for (const locale of ["", ".zh-CN"]) checkDownloads(`docs/${os}-app${locale}.md`, expected);
  }
  const checklist = read("docs/release.md");
  for (const file of zips) assert.ok(checklist.includes(file), file);
  for (const [key, file] of Object.entries({ npm: tarball, ...installers })) {
    assert.ok(checklist.includes(`\`pi-web-desktop-${key}\` | \`${file}\``), file);
  }
});

test("every README documents the same CLI, compatibility and manual release inputs", () => {
  for (const path of guides) {
    const content = read(path);
    for (const text of [`@${repo}`, "pi-web-desktop status", "PI_WEB_DESKTOP_HOSTNAME", "PI_WEB_HOSTNAME",
      "PI_CODING_AGENT_DIR", "agegr/pi-web", "nightly", "workflow_dispatch", "`tag`", "`confirm_sha`", "CI"]) {
      assert.ok(content.includes(text), `${path}: ${text}`);
    }
  }
});

// Run the actual static script with a local release fixture, never the network.
async function page(latest, userAgent = "Windows", hints = {}) {
  const nodes = new Map();
  function element(key) {
    if (!nodes.has(key)) nodes.set(key, {
      hidden: true, classList: { add() {}, toggle() {} }, addEventListener() {},
      replaceChildren(child) { this.child = child; },
    });
    return nodes.get(key);
  }
  const links = cards.map(([, key, href]) => Object.assign(element(`[data-installer="${key}"]`), { href }));
  const groups = {
    "[data-portable]": portable.map(([, href]) => ({ href })),
    "[data-installer]": links, "[data-release-only]": [element("downloads")] };
  element("#primary-download").href = "#install";
  element("#release-notice").hidden = false;
  let requested;
  runInNewContext(script, {
    document: { documentElement: {}, querySelector: element, querySelectorAll: (key) => groups[key] ?? [], createElement: () => ({}) },
    navigator: { userAgent, language: "en", ...hints }, scrollY: 0, addEventListener() {},
    fetch: async (url) => { requested = url; return { ok: !!latest, json: async () => latest }; },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(requested, `https://api.github.com/repos/${repo}/releases/latest`);
  return element;
}

const release = {
  tag_name: "v0.26.0", draft: false, prerelease: false,
  assets: files.map((name) => ({ name, state: "uploaded", size: 1024 })),
};

test("unpublished, draft, prerelease and incomplete releases never enable downloads", async () => {
  assert.match(html, /id="primary-download" href="#install"/);
  assert.equal(html.match(/data-release-only hidden/g)?.length, 4);
  for (const candidate of [null, { ...release, draft: true }, { ...release, prerelease: true },
    { ...release, tag_name: "nightly" }, { ...release, tag_name: "v0.26.0-rc.1" },
    { ...release, assets: [...release.assets, { name: "desktop-sources", state: "uploaded", size: 1024 }] },
    ...[{ state: "starter" }, { size: 0 }, { name: "unrelated.dmg" }].map((change) => ({
      ...release, assets: release.assets.with(1, { ...release.assets[1], ...change }),
    })),
    ...files.map((file) => ({ ...release, assets: release.assets.filter(({ name }) => name !== file) }))]) {
    const get = await page(candidate);
    assert.equal(get("#primary-download").href, "#install");
    assert.equal(get("#release-notice").hidden, false);
    assert.equal(get("#release-pill").hidden, true);
    assert.equal(get("downloads").hidden, true);
  }
});

test("portable links require both uploaded ZIPs while older releases keep working", async () => {
  assert.match(html, /id="portable-downloads" hidden/);
  const previous = await page(release);
  assert.equal(previous("downloads").hidden, false);
  assert.equal(previous("#portable-downloads").hidden, true);
  const additions = zips.map((name) => ({ name, state: "uploaded", size: 123 }));
  const withZips = (extra) => page({ ...release, assets: [...release.assets, ...extra] });
  const complete = await withZips(additions);
  assert.equal(complete("downloads").hidden, false);
  assert.equal(complete("#portable-downloads").hidden, false);
  for (const partial of [[additions[0]], [additions[1]], [additions[0], additions[0]],
    [additions[0], { ...additions[1], size: 0 }], [additions[1], { ...additions[0], state: "starter" }]]) {
    const invalid = await withZips(partial);
    assert.equal(invalid("downloads").hidden, true);
    assert.equal(invalid("#portable-downloads").hidden, true);
  }
});

test("only Apple silicon gets a Mac download, with no alternate architecture", async () => {
  const cpu = (architecture) => ({ userAgentData: { getHighEntropyValues: async () => ({ architecture }) } });
  const get = await page(release, "Macintosh; Intel Mac OS X", { ...cpu("arm"), language: "zh-CN" });
  assert.equal(get("#primary-download").href, base + installers["macos-arm64"]);
  assert.equal(get("#primary-download").textContent, "下载 Mac 版");
  assert.equal(get("#download-other").hidden, true);
  assert.equal(get("#download-other").child, undefined);
  for (const [ua, hints] of [["Macintosh", cpu("x86")], ["Macintosh"], ["Macintosh", { ...cpu("arm"), maxTouchPoints: 5 }],
    ["iPhone"], ["Android"], ["Linux"]]) {
    const fallback = await page(release, ua, hints);
    assert.equal(fallback("#primary-download").href, "#install");
    assert.equal(fallback("#download-meta").hidden, true);
    assert.equal(fallback("downloads").hidden, false);
  }
});

test("a complete public release offers both Windows installers, matching the PC first", async () => {
  for (const [ua, arch, other] of [["Windows", "x64", "arm64"], ["Windows ARM64", "arm64", "x64"]]) {
    const get = await page(release, ua);
    assert.equal(get("downloads").hidden, false);
    assert.equal(get("#release-notice").hidden, true);
    assert.equal(get("#release-pill").hidden, false);
    assert.equal(get("#primary-download").href, base + installers[`windows-${arch}`]);
    assert.equal(get("#download-other").hidden, false);
    assert.equal(get("#download-other").child.href, base + installers[`windows-${other}`]);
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

test("the English and Chinese pages identify both standalone apps and the browser CLI", () => {
  assert.match(html, /<title>Pi Web Desktop:/);
  assert.match(script, /"meta.title": "Pi Web Desktop：/);
  for (const content of [html, script]) {
    for (const name of ["Pi Web Desktop.app", "Pi Web Desktop.exe", "Tauri", "DMG", "Setup.exe", `@${repo}`, "PI_WEB_DESKTOP_PORT", "nightly"]) {
      assert.ok(content.includes(name), name);
    }
  }
});

test("every line of the page has a Chinese translation", () => {
  const zhBlock = script.slice(script.indexOf("  zh: {"), script.indexOf("\n  },\n};"));
  const translated = new Set([...zhBlock.matchAll(/^\s+"?([\w.]+)"?:/gm)].map(([, key]) => key));
  const keys = [...html.matchAll(/data-i18n(?:-html)?="([^"]+)"/g)].map(([, key]) => key);
  assert.ok(keys.length > 20);
  assert.deepEqual(keys.filter((key) => !translated.has(key)), []);
});

test("the scene manifest and lock agree and Pages serves the compiled bundle", () => {
  const manifest = JSON.parse(read("site/scene/package.json"));
  const lock = JSON.parse(read("site/scene/package-lock.json"));
  assert.equal(manifest.name, "pi-web-desktop-site-scene");
  assert.equal(lock.name, manifest.name);
  assert.equal(lock.packages[""].name, manifest.name);
  assert.match(script, /import\("\.\/scene\.mjs"\)/);
  assert.match(read(".github/workflows/site-pages.yml"), /cp site\/scene\/dist\/scene\.mjs _site\/scene\.mjs/);
});

// node tests/contracts/p5-1-build.mjs apps/web/dist [--core]
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "typescript";

const root = resolve(process.argv[2]);
const core = process.argv.includes("--core");
const asset = path => readFileSync(join(root, path), "utf8");
const index = asset("index.html");
const assets = readdirSync(join(root, "assets"));
const scripts = assets.filter(name => name.endsWith(".js"));
const probe = "/icons/catppuccin/latte/_file.svg";

assert.match(index, /name="pi-web-build" content="[0-9a-f]{20}"/);
assert.match(index, /href="\/manifest\.webmanifest"/);
assert.ok(index.indexOf("pi-theme") > 0 && index.indexOf("pi-theme") < index.indexOf('type="module"'));
const font = index.match(/rel="preload" href="\/(assets\/noto-sans-mono-latin-wght-normal-[^"]+\.woff2)"/)?.[1];
assert.ok(font && readFileSync(join(root, font)).length > 10000);
assert.match(asset("Noto-Sans-Mono-LICENSE.txt"), /Open Font License/i);
assert.ok(!existsSync(join(root, "sw.test.mjs")));
for (const panel of ["SettingsPanel", "FileViewer", "TerminalPanel", "mermaid.core", "mermaid-parser.core", "zh-CN"]) {
  assert.ok(scripts.some(name => name.startsWith(panel + "-")), "missing separate chunk " + panel);
}

// Runtime RegExp probes with a fallback are valid on Safari 16.2. Only a
// lookbehind literal, including one in a lazy dependency, prevents parsing.
let foundProbe = false;
for (const file of scripts) {
  const source = asset("assets/" + file);
  assert.ok(!source.includes("process.env.NEXT_PUBLIC_"), file);
  if (core) assert.ok(!source.includes("components/remote-machines"), file);
  if (source.includes("?heartbeat=")) {
    assert.ok(source.includes(probe), "machine health URL must reference the shipped icon");
    foundProbe = true;
  }
  if (!/static\s*\{|\(\?<[!=]/.test(source)) continue;
  function visit(node) {
    assert.ok(!ts.isClassStaticBlockDeclaration(node), file + " contains a static block");
    if (ts.isRegularExpressionLiteral(node)) assert.ok(!/\(\?<[!=]/.test(node.text), file + " contains a lookbehind");
    ts.forEachChild(node, visit);
  }
  visit(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS));
}
assert.equal(foundProbe, !core);
if (foundProbe) assert.match(asset(probe), /<svg\b/);
console.log("PASS", scripts.length, "chunks checked", core ? "(core)" : "(complete)");

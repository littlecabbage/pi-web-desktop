// node tests/contracts/p5-1-build.mjs apps/web/dist [--core | --no-turn-preview]
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "typescript";

const root = resolve(process.argv[2]);
const core = process.argv.includes("--core");
const rail = !core && !process.argv.includes("--no-turn-preview");
const asset = path => readFileSync(join(root, path), "utf8");
const index = asset("index.html");
const assets = readdirSync(join(root, "assets"));
const scripts = assets.filter(name => name.endsWith(".js"));
const probe = "/icons/catppuccin/latte/_file.svg";

assert.match(index, /name="pi-web-build" content="[0-9a-f]{20}"/);
assert.match(index, /href="\/manifest\.webmanifest"/);
assert.ok(index.indexOf("pi-theme") > 0 && index.indexOf("pi-theme") < index.indexOf('type="module"'));
assert.doesNotMatch(index, /noto-sans-mono|fonts\.googleapis\.com/i);
assert.equal(assets.some(name => name.startsWith("noto-sans-mono-")), false);
assert.ok(assets.some(name => name.endsWith(".css") && asset("assets/" + name).includes("Menlo")));
assert.match(index, /href="\/favicon\.ico"/);
assert.ok(existsSync(join(root, "favicon.ico")));
assert.ok(!existsSync(join(root, "sw.test.mjs")));
for (const panel of ["SettingsPanel", "FileViewer", "TerminalPanel", "mermaid.core", "mermaid-parser.core", "zh-CN"]) {
  assert.ok(scripts.some(name => name.startsWith(panel + "-")), "missing separate chunk " + panel);
}

// Runtime RegExp probes with a fallback are valid on Safari 16.2. Only a
// lookbehind literal, including one in a lazy dependency, prevents parsing.
const railChunks = scripts.filter(name => /^TurnNavRail-/.test(name));
assert.equal(railChunks.length, rail ? 1 : 0, "turn navigation must load separately and only when installed");
assert.equal(assets.some(name => /^TurnNavRail-.*\.css$/.test(name)), rail);
let foundProbe = false;
for (const file of scripts) {
  const source = asset("assets/" + file);
  assert.ok(!source.includes("process.env.NEXT_PUBLIC_"), file);
  if (core) assert.ok(!source.includes("components/remote-machines"), file);
  assert.equal(source.includes("data-minimap-preview-box"), railChunks.includes(file), file);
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
console.log("PASS", scripts.length, "chunks checked", core ? "(core)" : rail ? "(complete)" : "(without turn-preview)");

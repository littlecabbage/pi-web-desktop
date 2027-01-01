import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { join, relative, resolve, sep } from "node:path";
import test from "node:test";
import ts from "typescript";

const root = resolve(import.meta.dirname, "..");
const config = ts.readConfigFile(join(root, "tsconfig.json"), ts.sys.readFile);
const { options } = ts.convertCompilerOptionsFromJson(config.config.compilerOptions, root);
const pathOf = file => relative(root, file).split(sep).join("/");

// Follow value imports, re-exports and lazy imports. Type declarations do not
// introduce a dependency into the browser bundle.
function imports(file) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
  const values = [];
  const browserTransport = pathOf(file) === "packages/component-sdk/src/client.ts";
  const pageProbe = pathOf(file) === "apps/web/src/app/page-part.ts"; // HEAD of the active document after a chunk error.
  const client = source.statements.find(node => ts.isImportDeclaration(node)
    && node.moduleSpecifier.text === "@pi-web-desktop/component-sdk/client");
  const importsFetch = client?.importClause?.namedBindings?.elements?.some(item =>
    item.propertyName?.text === "apiFetch" && item.name.text === "fetch");
  function visit(node) {
    if (!browserTransport && ts.isNewExpression(node)) {
      assert.notEqual(node.expression.getText(source), "EventSource", pathOf(file) + " must use openEvents");
    }
    if (!browserTransport && !pageProbe && ts.isCallExpression(node)) {
      if (["fetch", "globalThis.fetch", "window.fetch"].includes(node.expression.getText(source))) {
        assert.ok(importsFetch, pathOf(file) + " must use the browser client");
      }
    }
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const clause = node.importClause ?? node.exportClause;
      if (node.isTypeOnly || clause?.isTypeOnly) return;
      const bindings = clause?.namedBindings ?? clause;
      if (!clause?.name && bindings?.elements?.length && bindings.elements.every(item => item.isTypeOnly)) return;
      if (node.moduleSpecifier) values.push(node.moduleSpecifier.text);
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments.length && ts.isStringLiteral(node.arguments[0])) values.push(node.arguments[0].text);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return values;
}

test("web code and lazy panels remain browser-safe and only the web app owns AppShell", () => {
  const web = "apps/web/src/";
  const ui = "packages/ui/src/";
  const files = new Set(globSync([web + "**/*.{ts,tsx}", ui + "**/*.{ts,tsx}"], { cwd: root }));
  assert.ok(files.has(web + "app/AppShell.tsx"));
  assert.ok(files.has(ui + "SettingsUi.tsx"));
  for (const file of files) {
    const path = join(root, file);
    for (const name of imports(path)) {
      const edge = file + " imports " + name;
      assert.ok(!isBuiltin(name) && !/^(@tauri-apps\/|@pi-web-desktop\/(core|pi-runtime)|server-only)/.test(name), edge);
      // This leaf is a standalone JSON parser for partially streamed tool inputs.
      if (name.startsWith("@earendil-works/")) assert.equal(name, "@earendil-works/pi-ai/utils/json-parse", edge);
      if (file.startsWith(ui)) {
        const uiAllowed = name === "react"
          || name.startsWith(".")
          || name.startsWith("@base-ui/react/")
          || name === "clsx"
          || name === "tailwind-merge"
          || name === "class-variance-authority";
        assert.ok(uiAllowed, edge);
      }
      if (!/^(\.|@\/|@web\/|@pi-web-desktop\/)/.test(name) || /\.(css|svg|png)$/.test(name)) continue;
      const target = ts.resolveModuleName(name, path, options, ts.sys).resolvedModule;
      assert.ok(target, edge);
      const dest = pathOf(target.resolvedFileName);
      assert.ok(!/^(core|runtime|apps\/(?:desktop|server|cli))\//.test(dest), edge);
      if (file.startsWith(ui)) assert.ok(dest.startsWith(ui), edge);
      if (dest.startsWith("components/")) {
        const samePackage = file.startsWith(dest.split("/").slice(0, 2).join("/") + "/");
        assert.ok(samePackage || file === web + "component-host/manifest.generated.ts", edge);
      }
      assert.ok(!dest.startsWith("tests/fixtures/"), edge);
      if (file !== web + "main.tsx") assert.notEqual(dest, web + "app/AppShell.tsx", edge);
      files.add(dest);
    }
  }
});

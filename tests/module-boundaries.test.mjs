import assert from "node:assert/strict";
import { existsSync, globSync, readFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import test from "node:test";
import ts from "typescript";

const root = resolve(import.meta.dirname, "..");
const config = ts.readConfigFile(join(root, "tsconfig.json"), ts.sys.readFile);
const { options } = ts.convertCompilerOptionsFromJson(config.config.compilerOptions, root);
const local = file => relative(root, file).split(sep).join("/");
const origins = ["apps/{web,server,cli}/src", "core/src", "runtime/pi/src", "packages/*/src", "components/*"];
const source = origins.map(dir => dir + "/**/*.{ts,tsx}");
const catalog = /^apps\/(web|server)\/src\/component-host\/manifest\.generated\.ts$/;

// Cross-feature coordination belongs to the shell. A shared module may
// serve several screens, but it must not depend on one of those screens.
const webDomains = new Map([
  ["app", ["chat", "workspace", "settings", "debug", "component-host", "sessions", "models", "content"]],
  ["chat", ["component-host", "sessions", "models", "content"]],
  ["workspace", ["component-host", "sessions", "models", "content"]],
  ["settings", ["component-host", "sessions", "models", "content"]],
  ["debug", ["sessions", "content"]],
  ["sessions", []], ["models", []], ["content", []], ["component-host", []],
  ["client", []], ["storage", []], ["platform", []], ["hooks", []],
  ["main.tsx", ["app"]], ["vite-env.d.ts", []],
]);
const webBase = new Set(["client", "storage", "platform", "hooks"]);

function forbidden(file, target) {
  if (file.startsWith("apps/web/src/") && target.startsWith("apps/web/src/")) {
    const from = file.split("/")[3];
    const to = target.split("/")[3];
    return from !== to && !webBase.has(to) && !webDomains.get(from)?.includes(to);
  }
  if (target.startsWith("components/")) {
    const component = target.split("/").slice(0, 2).join("/") + "/";
    return !catalog.test(file) && !file.startsWith(component);
  }
  if (file.startsWith("components/") || file.startsWith("packages/") || file.startsWith("apps/web/")) {
    return /^(?:core|runtime|apps\/(?:cli|desktop|server))\//.test(target)
      || (!file.startsWith("apps/web/") && target.startsWith("apps/web/"));
  }
  if (file.startsWith("runtime/") || file.startsWith("core/")) return target.startsWith("apps/");
  return target.startsWith("apps/web/");
}

function checkComponentPath(file, specifier) {
  assert.doesNotMatch(specifier, /^(?:@web\/|@\/)|(?:^|\/)apps\/web\//, file + " imports " + specifier);
}

// Stylesheets can otherwise reach into the shell without a TypeScript edge.
test("component styles do not load private Web styles or assets", () => {
  for (const file of globSync("components/**/*.css", { cwd: root })) {
    const css = readFileSync(join(root, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, path] of css.matchAll(/(?:@import\s+|url\(\s*)["']?([^"'\s)]+)/gi)) {
      checkComponentPath(file, path);
    }
  }
});

// Include type-only references and lazy chunks. A type edge still matters when
// the package holding that type cannot be built independently of its consumer.
test("workspace modules respect ownership and stay acyclic, including types", () => {
  assert.equal(existsSync(join(root, "lib")), false);
  assert.equal(options.paths?.["@/lib/*"], undefined);
  const graph = new Map();
  const errors = [];
  const cache = ts.createModuleResolutionCache(root, name => name, options);
  for (const name of globSync(source, { cwd: root })) {
    const path = join(root, name);
    const file = local(path);
    if (file.startsWith("apps/web/src/")) {
      assert.ok(webDomains.has(file.split("/")[3]), "Declare the Web domain before adding " + file);
      assert.doesNotMatch(file, /^apps\/web\/src\/(?:lib|utils|common)\//);
    }
    const edges = new Set();
    graph.set(file, edges);
    const imports = ts.preProcessFile(readFileSync(path, "utf8"), true, true).importedFiles;
    for (const { fileName: specifier } of imports) {
      if (file.startsWith("components/")) {
        checkComponentPath(file, specifier);
      }
      if (!/^(\.|@\/|@web\/|@pi-web-desktop\/)/.test(specifier) || /\.(css|svg|png)$/.test(specifier)) continue;
      const resolved = ts.resolveModuleName(specifier, path, options, ts.sys, cache).resolvedModule;
      if (!resolved) {
        errors.push(file + " cannot resolve " + specifier);
        continue;
      }
      const target = local(resolved.resolvedFileName);
      if (forbidden(file, target)) errors.push(file + " imports " + target);
      edges.add(target);
    }
  }
  assert.ok(graph.has("apps/web/src/app/AppShell.tsx") && graph.has("runtime/pi/src/sessions/start.ts"));
  const done = new Set();
  const path = [];
  function walk(file) {
    if (done.has(file)) return;
    const cycle = path.indexOf(file);
    if (cycle !== -1) {
      errors.push([...path.slice(cycle), file].join(" -> "));
      return;
    }
    path.push(file);
    for (const next of graph.get(file) ?? []) walk(next);
    path.pop();
    done.add(file);
  }
  for (const file of graph.keys()) walk(file);
  assert.deepEqual(errors, []);
});

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { assembleComponents } from "./components.mjs";

function workspace(t) {
  const root = mkdtempSync(join(tmpdir(), "component-assembly-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "package.json"), '{"type":"module"}');
  return root;
}

function add(root, id, changes = {}) {
  const dir = join(root, "components", id);
  mkdirSync(dir, { recursive: true });
  const manifest = { id, protocol: 1, capabilities: ["panel"], web: "panel.mjs", ...changes };
  writeFileSync(join(dir, "component.json"), JSON.stringify(manifest));
  writeFileSync(join(dir, "panel.mjs"), 'export default { activate: () => "panel" };');
  return dir;
}

async function catalogs(root, revision = 1) {
  const load = file => import(pathToFileURL(join(root, file)).href + "?v=" + revision);
  const { webComponents } = await load("apps/web/src/component-host/manifest.generated.ts");
  const { serverComponents } = await load("apps/server/src/component-host/manifest.generated.ts");
  return { webComponents, serverComponents };
}

test("no component directory or only test fixtures produces two empty manifests", async t => {
  const root = workspace(t);
  add(join(root, "tests"), "fixture");
  assert.deepEqual(assembleComponents(root), []);
  assert.deepEqual(await catalogs(root), { webComponents: [], serverComponents: [] });
});

test("assembly emits independent lazy imports and drops removed packages on the next build", async t => {
  const root = workspace(t);
  const dir = add(root, "probe", { server: "server.mjs", capabilities: ["panel", "call"] });
  writeFileSync(join(dir, "server.mjs"), 'throw new Error("lazy failure");');
  add(root, "client");
  assert.deepEqual(assembleComponents(root), ["client", "probe"]);
  const { webComponents, serverComponents } = await catalogs(root);
  assert.deepEqual(webComponents.map(c => c.id), ["client", "probe"]);
  assert.deepEqual(serverComponents.map(c => c.id), ["client", "probe"]);
  assert.equal(serverComponents[0].load, undefined);
  assert.equal((await webComponents[1].load()).activate(), "panel");
  await assert.rejects(serverComponents[1].load(), /lazy failure/);
  assert.equal((await webComponents[0].load()).activate(), "panel");

  renameSync(dir, join(root, "uninstalled"));
  assert.deepEqual(assembleComponents(root), ["client"]);
  const next = await catalogs(root, 2);
  assert.deepEqual(next.webComponents.map(c => c.id), ["client"]);
  assert.deepEqual(next.serverComponents.map(c => c.id), ["client"]);
});

test("duplicate ids, conflicting entries and invalid packages never suppress unrelated panels", async t => {
  const root = workspace(t);
  add(root, "valid");
  add(root, "dup");
  add(root, "duplicate", { id: "dup" });
  add(root, "wrong-id", { id: "mismatch" });
  add(root, "version", { protocol: 2 });
  add(root, "paths", { web: "../valid/panel.mjs" });
  add(root, "missing", { web: "missing.tsx" });
  add(root, "unknown", { capabilities: ["panel", "write"] });
  add(root, "conflict", { capabilities: ["panel", "call"], server: "panel.mjs" });
  add(root, "no-server", { capabilities: ["panel", "call"] });
  add(root, "no-grant", { server: "server.mjs" });
  const link = add(root, "link", { web: "other/panel.mjs" });
  symlinkSync(join(root, "components", "valid"), join(link, "other"), "junction");
  const warnings = [];
  assert.deepEqual(assembleComponents(root, warning => warnings.push(warning)), ["valid"]);
  assert.equal(warnings.filter(warning => warning.includes("duplicate component id")).length, 2);
  assert.ok(warnings.some(warning => warning.includes("Conflicting component entries")));
  assert.ok(warnings.some(warning => warning.includes("Unsupported component protocol")));
  const { webComponents, serverComponents } = await catalogs(root);
  assert.deepEqual(webComponents.map(c => c.id), ["valid"]);
  assert.deepEqual(serverComponents.map(c => c.id), ["valid"]);
});

test("two bundles cannot claim the same dedicated endpoint", t => {
  const root = workspace(t);
  const config = { capabilities: ["panel", "endpoint"], endpoint: "one-name", server: "server.mjs" };
  for (const name of ["first", "second"]) {
    writeFileSync(join(add(root, name, config), config.server), "export default async () => new Response();");
  }
  const warnings = [];
  assert.deepEqual(assembleComponents(root, message => warnings.push(message)), []);
  assert.equal(warnings.filter(message => message.includes("duplicate component endpoint")).length, 2);
});

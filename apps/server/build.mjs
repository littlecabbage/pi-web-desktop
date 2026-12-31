import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const out = resolve(process.argv[2] || join(import.meta.dirname, "dist"));
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const result = await build({
  absWorkingDir: root,
  entryPoints: ["apps/server/src/main.ts"],
  outfile: join(out, "server.mjs"),
  bundle: true,
  define: { "process.env.NEXT_PUBLIC_APP_VERSION": JSON.stringify(pkg.version) },
  platform: "node",
  target: "node22.19",
  format: "esm",
  banner: { js: 'import { createRequire as __nodeRequire } from "node:module"; const require = __nodeRequire(import.meta.url);' },
  external: Object.keys(pkg.dependencies),
  metafile: true,
});

// Workspace sources are in the bundle. Preserve the production versions of
// external packages (notably pi, which looks up its own assets at runtime).
const dependencies = {};
for (const { imports } of Object.values(result.metafile.outputs)) {
  for (const { path, external } of imports) {
    if (!external || isBuiltin(path)) continue;
    const name = path.split("/").slice(0, path.startsWith("@") ? 2 : 1).join("/");
    if (!pkg.dependencies[name] || name === "next") throw new Error("Unsupported server import: " + path);
    dependencies[name] = pkg.dependencies[name];
  }
}
writeFileSync(join(out, "package.json"), JSON.stringify({
  name: "pi-web-desktop-service", private: true, version: pkg.version,
  engines: pkg.engines, scripts: { start: "node server.mjs" }, dependencies,
}, null, 2) + "\n");

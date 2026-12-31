import { globSync, readFileSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const portable = (file) => file.split(sep).join("/");

export function testInventory(cwd) {
  const files = globSync("**/*.test.mjs", {
    cwd,
    exclude: ["**/node_modules/**", "apps/desktop/src-tauri/target/**", "apps/desktop/out/**", "apps/*/dist/**", "test-results/**"],
  }).map(portable).sort();
  // pi-buddy owns a bundle step and an independent npm test command.
  const independent = files.filter(file => file.startsWith("examples/pi-buddy/"));
  const root = files.filter(file => !independent.includes(file));
  const { scripts } = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
  const globs = [...scripts.test.matchAll(/"([^"]+\.test\.mjs)"/g)].map(match => match[1]);
  const selected = globSync(globs, { cwd }).map(portable).sort();
  const byDirectory = {};
  for (const file of root) {
    const directory = file.split("/")[0];
    byDirectory[directory] = (byDirectory[directory] ?? 0) + 1;
  }
  return { root, selected, byDirectory, independent };
}

async function routes(cwd) {
  const entry = join(cwd, "apps/server/src/routes/index.ts");
  const { apiRoutes } = await createJiti(entry, { tsconfigPaths: true }).import(entry);
  return Object.fromEntries(apiRoutes.map(({ path, methods }) => [path, methods.join(" ")]));
}

async function defaultManifest(cwd) {
  const entry = join(cwd, "lib/web-manifest.ts");
  const { webManifestResponse } = await createJiti(entry, { tsconfigPaths: true, fsCache: false }).import(entry);
  const names = ["PI_WEB_DESKTOP_APP_NAME", "PI_WEB_APP_NAME"];
  const saved = names.map(key => process.env[key]);
  try {
    for (const key of names) delete process.env[key];
    const response = webManifestResponse();
    return { status: response.status, contentType: response.headers.get("content-type"), body: await response.json() };
  } finally {
    names.forEach((key, index) => {
      if (saved[index] !== undefined) process.env[key] = saved[index];
    });
  }
}

export async function inventory(cwd, commit) {
  const { byDirectory, independent } = testInventory(cwd);
  const api = await routes(cwd);
  const resources = globSync("public/**/*", { cwd })
    .filter(file => !file.endsWith(".test.mjs") && statSync(join(cwd, file)).isFile())
    .map(file => portable(file).replace(/^(public|app)/, "")).sort();
  const manifest = { path: "/manifest.webmanifest", methods: "GET", ...await defaultManifest(cwd) };
  return { commit, api, manifest, resources, tests: { byDirectory, independent } };
}

// Run against a clean archive with its dependencies installed, not a candidate:
// node tests/inventory.mjs <archive-root> <commit> > tests/fixtures/p0-inventory.json
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , root, commit] = process.argv;
  if (!root || !commit) throw new Error("Expected archive root and commit");
  console.log(JSON.stringify(await inventory(resolve(root), commit), null, 2));
}

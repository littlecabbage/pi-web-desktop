// node packaging/assemble-cli.mjs <empty staging directory>
// npm pack <staging directory> --pack-destination <output directory>
import { createHash } from "node:crypto";
import { copyFileSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(import.meta.dirname, "..");

export function assemble(source, destination) {
  const read = key => readFileSync(join(source, key));
  const json = key => JSON.parse(read(key));
  const pkg = json("package.json");
  const server = json("apps/server/dist/package.json");
  const cli = json("apps/cli/package.json");
  if (server.version !== pkg.version) throw new Error("Server version does not match package");
  const dependencies = { ...server.dependencies, ...cli.dependencies };
  for (const name of ["node-pty", "@earendil-works/pi-coding-agent", "proper-lockfile"]) {
    if (!dependencies[name]) throw new Error("Missing server dependency " + name);
  }
  for (const [name, version] of Object.entries(dependencies)) {
    if (name === "next" || name.startsWith("@pi-web-desktop/") || version !== pkg.dependencies[name]) {
      throw new Error("Unexpected runtime dependency " + name);
    }
  }
  mkdirSync(destination, { recursive: true });
  if (readdirSync(destination).length) throw new Error("Package staging directory must be empty");

  const hash = createHash("sha256");
  function copy(key) {
    const from = join(source, key);
    const to = join(destination, key);
    const stat = lstatSync(from);
    if (stat.isDirectory()) {
      for (const child of readdirSync(from).sort()) {
        if (child === "node_modules" || child.startsWith(".") || child.endsWith(".map")) continue;
        copy(key + "/" + child);
      }
      return;
    }
    if (!stat.isFile()) throw new Error("Package inputs must be regular files: " + key);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    hash.update(key).update("\0").update(read(key));
  }
  read("apps/web/dist/index.html");
  copy("apps/web/dist");
  copy("apps/server/dist/server.mjs");
  copy("apps/cli/dist/main.mjs");
  for (const file of [
    "browser-opener", "desktop-env", "network-addresses", "node-version",
    "pi-web", "pi-web-commands", "pi-web-node-args", "pi-web-options", "pi-web-update",
    "prepare-terminal", "process-lifecycle", "run-records",
  ]) copy("bin/" + file + ".js");
  for (const file of ["bin/legacy-identifiers.mjs", "LICENSE", "README.md"]) copy(file);
  const piWebDesktopBuild = hash.digest("hex");
  const { name, version, description, homepage, repository, bugs, license, publishConfig, engines, bin } = pkg;
  writeFileSync(join(destination, "package.json"), JSON.stringify({
    name, version, description, homepage, repository, bugs, license, publishConfig, engines, bin,
    piWebDesktopBuild, dependencies, scripts: { postinstall: pkg.scripts.postinstall, start: "node bin/pi-web.js --no-open" },
  }, null, 2) + "\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  if (!process.argv[2]) throw new Error("Expected an empty staging directory");
  assemble(root, resolve(process.argv[2]));
}

// Only for the disposable Actions checkout. Keep local builds pinned and
// leave all third-party crate versions and checksums in Cargo.lock intact.
import { readFileSync, writeFileSync } from "node:fs";

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("Expected a numeric desktop release version");

const files = ["Cargo.toml", "Cargo.lock"].map((name) => {
  const path = new URL("./src-tauri/" + name, import.meta.url);
  const source = readFileSync(path, "utf8");
  const pattern = /^(name = "pi-web-desktop"\r?\nversion = ")(\d+\.\d+\.\d+)"$/gm;
  const matches = [...source.matchAll(pattern)];
  if (matches.length !== 1) throw new Error("Unexpected desktop package in " + name);
  return { path, previous: matches[0][2], content: source.replace(pattern, (_, prefix) => prefix + version + '"') };
});
if (files[0].previous !== files[1].previous) throw new Error("Desktop manifest and lockfile disagree");
for (const file of files) writeFileSync(file.path, file.content);

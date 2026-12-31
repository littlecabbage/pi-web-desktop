"use strict";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- CommonJS desktop preload.
const fs = require("node:fs");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- CommonJS desktop preload.
const path = require("node:path");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- CommonJS desktop preload.
const { PRERENDER_MANIFEST, PREVIEW_PROPS } = require("./rotate-preview-secrets");

let projectDir;

// Windows closes the entire job on exit. Only collect earlier launches whose
// launcher is gone, since another Windows session may use the same profile.
function collectOldProjects(root) {
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const match = /^run-(\d+)-[a-zA-Z0-9]{6}$/.exec(entry.name);
    if (!match || !entry.isDirectory()) continue;
    try {
      process.kill(Number(match[1]), 0);
    } catch (error) {
      if (error.code !== "ESRCH") continue;
      try {
        fs.rmSync(path.join(root, entry.name), { recursive: true, force: true });
      } catch {
        // WebView or a scanner may still have a handle. Try next launch.
      }
    }
  }
}

// Called by the desktop preload only. The installed files can be read-only
// or held open without FILE_SHARE_DELETE. Never replace them in place.
function stageWindowsProject(source, localAppData) {
  const root = path.join(localAppData, "io.github.littlecabbage.pi-web-desktop", "next");
  fs.mkdirSync(root, { recursive: true });
  collectOldProjects(root);
  const run = fs.mkdtempSync(path.join(root, `run-${process.pid}-`));
  const app = path.join(run, "app");
  fs.mkdirSync(app);
  // npm can nest some dependencies in the package and hoist the rest.
  fs.symlinkSync(path.resolve(source, "../.."), path.join(run, "node_modules"), "junction");
  for (const name of ["public", "node_modules"]) {
    const dir = path.join(source, name);
    if (fs.existsSync(dir)) fs.symlinkSync(dir, path.join(app, name), "junction");
  }
  for (const name of ["next.config.mjs", "package.json"]) {
    fs.copyFileSync(path.join(source, name), path.join(app, name));
  }
  const next = path.join(source, ".next");
  const skip = new Set([PRERENDER_MANIFEST, PREVIEW_PROPS, "cache"].map((file) => path.join(next, file)));
  fs.cpSync(next, path.join(app, ".next"), { recursive: true, filter: (file) => !skip.has(file) });
  projectDir = app;
  return app;
}

module.exports = { stageWindowsProject, get projectDir() { return projectDir; } };

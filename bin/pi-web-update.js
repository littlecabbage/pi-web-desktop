"use strict";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { execFileSync, spawnSync } = require("child_process");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require("fs");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require("path");

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { name: packageName } = require("../package.json");

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { childEnv } = require("./desktop-env");

// The installed CLI ships without packages/contracts/src/brand.ts. npm publication is optional;
// a release tarball must never be silently replaced by a registry package.
const REPOSITORY = "littlecabbage/pi-web-desktop";
const TARBALL = "pi-web-desktop.tgz";
const LATEST_RELEASE_URL = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;
const FETCH_TIMEOUT_MS = 10_000;

// Port of apps/server/src/services/app-update.ts (bin cannot import TypeScript).
function parseStableVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) return null;
  const parts = match.slice(1).map(Number);
  return parts.every(Number.isSafeInteger) ? parts : null;
}

function isNewerStableVersion(candidate, current) {
  const candidateParts = parseStableVersion(candidate);
  const currentParts = parseStableVersion(current);
  if (!candidateParts || !currentParts) return false;
  for (let index = 0; index < candidateParts.length; index += 1) {
    if (candidateParts[index] !== currentParts[index]) {
      return candidateParts[index] > currentParts[index];
    }
  }
  return false;
}

async function fetchLatestVersion() {
  const response = await fetch(LATEST_RELEASE_URL, {
    headers: { Accept: "application/vnd.github+json" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub Releases returned HTTP ${response.status}`);
  const { tag_name: tag, draft, prerelease, assets } = await response.json();
  const version = typeof tag === "string" && tag.startsWith("v") ? tag.slice(1) : "";
  if (draft || prerelease || !parseStableVersion(version)) {
    throw new Error("GitHub Releases returned an invalid version");
  }
  if (!Array.isArray(assets) || !assets.some((asset) => asset?.name === TARBALL)) {
    throw new Error(`Release ${tag} is missing ${TARBALL}`);
  }
  return version;
}

// npm's own CLI script run through this node, so no shell is needed on
// Windows (same lookup as apps/server/src/services/settings/node-cli.ts). null: no way to run npm safely.
function findNpmInvocation(args, nodeDir = path.dirname(process.execPath), platform = process.platform, exists = fs.existsSync) {
  for (const script of [
    path.join(nodeDir, "node_modules", "npm", "bin", "npm-cli.js"),
    path.join(nodeDir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"),
  ]) {
    if (exists(script)) return { command: process.execPath, args: [script, ...args] };
  }
  return platform === "win32" ? null : { command: "npm", args };
}

function realpathOrSelf(target, realpath = fs.realpathSync) {
  try {
    return realpath(target);
  } catch {
    return path.resolve(target);
  }
}

// "global": pkgDir is <npm root -g>/<package name>; "npx": an npx cache; else "other".
function getInstallKind({ pkgDir, npmRoot, realpath = fs.realpathSync }) {
  const realPkgDir = realpathOrSelf(pkgDir, realpath);
  if (realPkgDir.split(/[\\/]/).includes("_npx")) return "npx";
  if (!npmRoot) return "other";
  const inGlobalRoot = path.normalize(realPkgDir) === path.join(realpathOrSelf(npmRoot, realpath), packageName);
  return inGlobalRoot ? "global" : "other";
}

function getGlobalNpmRoot() {
  const invocation = findNpmInvocation(["root", "-g"]);
  if (!invocation) return null;
  try {
    return execFileSync(invocation.command, invocation.args, { encoding: "utf8", timeout: 30_000, env: childEnv() }).trim();
  } catch {
    return null;
  }
}

function runNpmInstall(tarball) {
  const invocation = findNpmInvocation(["install", "-g", tarball]);
  if (!invocation) return null;
  const result = spawnSync(invocation.command, invocation.args, { stdio: "inherit", env: childEnv() });
  return result.status ?? 1;
}

async function runUpdate({
  check,
  currentVersion,
  pkgDir,
  listRecords,
  formatRecord,
  fetchLatest = fetchLatestVersion,
  getNpmRoot = getGlobalNpmRoot,
  install = runNpmInstall,
  realpath = fs.realpathSync,
  log = console.log,
  error = console.error,
}) {
  let latest;
  try {
    latest = await fetchLatest();
  } catch (fetchError) {
    error(`Could not check for updates: ${fetchError.message}`);
    return 1;
  }
  if (latest === null) {
    log("No stable Pi Web Desktop release is available.");
    return 0;
  }
  if (!isNewerStableVersion(latest, currentVersion)) {
    log(`pi-web-desktop ${currentVersion} is up to date.`);
    return 0;
  }
  log(`pi-web-desktop ${latest} is available (installed: ${currentVersion}).`);
  if (check) return 0;

  // A running service may load more assets; never replace it underneath.
  const running = await listRecords();
  if (running.length > 0) {
    error(`pi-web-desktop is running:\n${running.map(formatRecord).join("\n")}\nRun \`pi-web-desktop stop\` first, then update.`);
    return 1;
  }

  // Pin the exact stable tag we checked, never a URL supplied in metadata.
  const tarball = `https://github.com/${REPOSITORY}/releases/download/v${latest}/${TARBALL}`;
  const manualCommand = `npm install -g ${tarball}`;
  const kind = getInstallKind({ pkgDir, npmRoot: getNpmRoot(), realpath });
  if (kind === "npx") {
    error(`This pi-web-desktop runs from the npx cache. Run \`npx ${tarball}\` instead.`);
    return 1;
  }
  if (kind !== "global") {
    error(`This pi-web-desktop is not a global npm install. Update it yourself, for example: ${manualCommand}`);
    return 1;
  }

  const code = install(tarball);
  if (code === null) {
    error(`Could not find npm. Run: ${manualCommand}`);
    return 1;
  }
  return code;
}

module.exports = { findNpmInvocation, getInstallKind, isNewerStableVersion, runUpdate };

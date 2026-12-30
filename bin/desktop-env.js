"use strict";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { isLoopbackHostname } = require("./network-addresses");

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { previousEnv } = require("./legacy-identifiers");

const prefixes = ["PI_WEB_DESKTOP", "PI_WEB", previousEnv];
const PASSWORD_NAMES = new Set(prefixes.map((prefix) => prefix + "_PASSWORD"));
const IPC_NAMES = new Set(prefixes.map((prefix) => prefix + "_LAUNCHER_IPC"));

function unsafeLegacyHostname(name, value) {
  const key = name.toUpperCase();
  return (key === "PI_WEB_HOSTNAME" || key === previousEnv + "_HOSTNAME") && !isLoopbackHostname(value);
}

// Shared by the standalone launcher and the Next.js server. Resolve at the
// point of use: Next also loads .env files, and not every start uses our CLI.
/**
 * @param {string} suffix
 * @param {Record<string, string | undefined>} [env]
 * @returns {string | undefined}
 */
function desktopEnv(suffix, env = process.env) {
  const legacy = `PI_WEB_${suffix}`;
  if (suffix === "PASSWORD") return undefined;
  const current = env[`PI_WEB_DESKTOP_${suffix}`];
  if (current !== undefined) return current;
  // A direct Next.js start must not trust a legacy network bind as an allowed Host.
  return unsafeLegacyHostname(legacy, env[legacy]) ? undefined : env[legacy];
}

// Old installations may still export secrets. Discard them even on a
// direct Next.js start, where .env loads after the CLI would run.
function discardLegacyPasswords(env = process.env) {
  for (const name of Object.keys(env)) {
    if (PASSWORD_NAMES.has(name.toUpperCase())) delete env[name];
  }
}

function childEnv(env = process.env) {
  const clean = { ...env };
  discardLegacyPasswords(clean);
  for (const name of Object.keys(clean)) {
    if (IPC_NAMES.has(name.toUpperCase()) || unsafeLegacyHostname(name, clean[name])) delete clean[name];
  }
  return clean;
}

module.exports = { desktopEnv, childEnv, discardLegacyPasswords };

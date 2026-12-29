"use strict";

// Shared by the standalone launcher and the Next.js server. Resolve at the
// point of use: Next also loads .env files, and not every start uses our CLI.
/**
 * @param {string} suffix
 * @param {Record<string, string | undefined>} [env]
 * @returns {string | undefined}
 */
function wbEnv(suffix, env = process.env) {
  return env[`PI_WB_${suffix}`] ?? env[`PI_WEB_${suffix}`];
}

// Old installations may still export secrets. Discard them even on a
// direct Next.js start, where .env loads after the CLI would run.
function discardLegacyPasswords(env = process.env) {
  for (const name of Object.keys(env)) {
    if (/^PI_(?:WB|WEB)_PASSWORD$/i.test(name)) delete env[name];
  }
}

function childEnv(env = process.env) {
  const clean = { ...env };
  discardLegacyPasswords(clean);
  for (const name of Object.keys(clean)) {
    if (/^PI_(?:WB|WEB)_LAUNCHER_IPC$/i.test(name)) delete clean[name];
  }
  return clean;
}

module.exports = { wbEnv, discardLegacyPasswords, childEnv };

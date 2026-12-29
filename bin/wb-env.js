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

// Never let an empty setting from a launcher turn off an existing password.
function webPassword(env = process.env) {
  return env.PI_WB_PASSWORD || env.PI_WEB_PASSWORD;
}

// The server needs its password, not browser openers or npm lifecycle scripts.
function childEnv(env = process.env) {
  const clean = { ...env };
  for (const name of Object.keys(clean)) {
    if (/^PI_(?:WB|WEB)_(?:PASSWORD|LAUNCHER_IPC)$/i.test(name)) delete clean[name];
  }
  return clean;
}

module.exports = { wbEnv, webPassword, childEnv };

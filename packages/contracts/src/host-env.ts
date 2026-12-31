// Also filtered by bin/desktop-env.js, the standalone CommonJS launcher.
// Includes the retired nightly prefix for cleanup only.
const prefixes = ["PI_WEB_DESKTOP", "PI_WEB", "PI_WB"];

export const HOST_PASSWORD_NAMES: readonly string[] = prefixes.map((prefix) => prefix + "_PASSWORD");
export const HOST_IPC_NAMES: readonly string[] = prefixes.map((prefix) => prefix + "_LAUNCHER_IPC");

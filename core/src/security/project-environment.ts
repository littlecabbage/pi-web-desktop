import { HOST_IPC_NAMES, HOST_PASSWORD_NAMES } from "@pi-web-desktop/contracts/host-env";

// Shared by project shells and stdio MCP servers.
function isHostRuntimeVariable(name: string, platform: NodeJS.Platform): boolean {
  const comparableName = platform === "win32" ? name.toUpperCase() : name;
  return comparableName === "PORT"
    || comparableName === "NODE_ENV"
    || comparableName.startsWith("NEXT_")
    || HOST_PASSWORD_NAMES.includes(comparableName)
    || HOST_IPC_NAMES.includes(comparableName);
}

export function sanitizeProjectCommandEnvironment(
  baseEnvironment: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform,
): NodeJS.ProcessEnv {
  const environment = { ...baseEnvironment };
  for (const name of Object.keys(environment)) {
    if (isHostRuntimeVariable(name, platform)) delete environment[name];
  }
  return environment;
}

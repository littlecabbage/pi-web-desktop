// Only non-network runtime settings accept both names. Binding and password
// policy stay in the launcher and the HTTP host.
type RuntimeSetting = "IDLE_TIMEOUT_MS" | "SHUTDOWN_DEADLINE_MS" | "WORKTREE_BASE_SUFFIX";

export function desktopEnv(suffix: RuntimeSetting): string | undefined {
  return process.env[`PI_WEB_DESKTOP_${suffix}`] ?? process.env[`PI_WEB_${suffix}`];
}

import { getAgentDir, SettingsManager, type ModelRuntime } from "@earendil-works/pi-coding-agent";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { getSharedModelRuntime, loadModelRuntime } from "@pi-web-desktop/pi-runtime/models/runtime";
import { rememberProviderModels } from "./deferred-provider-models";
import { getProjectTrustStatus, projectTrustReloadOptions } from "./project-trust";

export { createLoginOptions } from "@pi-web-desktop/pi-runtime/models/oauth";
export { invalidateModelRuntimeWithExtensions } from "@pi-web-desktop/pi-runtime/models/runtime";

/** OAuth and network refresh mutate their runtime, so they never borrow a reader's. */
export function createModelRuntimeWithExtensions(signal?: AbortSignal): Promise<ModelRuntime> {
  const agentDir = getAgentDir();
  return loadModelRuntime(rememberProviderModels, { cwd: agentDir, agentDir, modelRuntimeSignal: signal });
}

export function getModelRuntimeWithExtensions(): Promise<ModelRuntime> {
  return getSharedModelRuntime(rememberProviderModels);
}

/**
 * Build a SettingsManager for `cwd` honoring project trust, without loading
 * extensions or scanning skills/prompts/themes. Trusted by the folder's
 * decision, as a session's settings are (`startRpcSession()`).
 */
export function createSettingsManagerForCwd(cwd: string, agentDir = getAgentDir()): SettingsManager {
  return SettingsManager.create(cwd, agentDir, { projectTrusted: getProjectTrustStatus(cwd, agentDir).trusted });
}

/**
 * Whether `cwd` is trusted and declares project-local extensions or packages
 * that require a per-cwd extension load instead of reusing the shared runtime.
 */
export function hasProjectExtensionOverrides(cwd: string, settingsManager: SettingsManager): boolean {
  if (!cwd || !settingsManager.isProjectTrusted()) return false;
  const project = settingsManager.getProjectSettings();
  return Boolean(
    (project.extensions && project.extensions.length > 0)
    || (project.packages && project.packages.length > 0)
    || existsSync(join(cwd, ".pi", "extensions")),
  );
}

/**
 * Return the extension-loaded ModelRuntime for `cwd`.
 *
 * Folders without trusted project extensions/packages reuse the process-shared
 * runtime (`getModelRuntimeWithExtensions()`), which refreshes `models.json`,
 * `auth.json`, and `models-store.json` offline without re-importing extensions
 * or clearing the SDK's single-cwd extension cache across folders.
 */
export async function getModelRuntimeForCwd(
  cwd: string,
  settingsManager: SettingsManager,
  agentDir = getAgentDir(),
): Promise<ModelRuntime> {
  if (!hasProjectExtensionOverrides(cwd, settingsManager)) {
    return getModelRuntimeWithExtensions();
  }
  const trustReloadOptions = projectTrustReloadOptions(cwd, agentDir);
  return loadModelRuntime(rememberProviderModels, {
    cwd,
    agentDir,
    settingsManager,
    ...(trustReloadOptions ? { resourceLoaderReloadOptions: trustReloadOptions } : {}),
  });
}

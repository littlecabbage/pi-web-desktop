import type {
  CodemodeSandboxStatus,
  McpAvailability,
  McpCodemodeInfo,
  McpConfigFileInfo,
  McpProjectInfo,
  McpResponse,
  McpServerInfo,
} from "@pi-web-desktop/contracts/mcp";
import { readMcpServerConfigs } from "./config-read.ts";
import {
  isMcpDisabledByOperator,
  mcpDisableVariable,
  peekCodemodeSandbox,
  readBuiltinExtensionSwitches,
  type BuiltinExtensionName,
  type BuiltinExtensionSwitch,
} from "../extensions/builtins.ts";
import {
  CODEMODE_INLINE_BUDGET_DEFAULT,
  CODEMODE_INLINE_BUDGET_MAX,
  readCodemodePreference,
  readCodemodeSettings,
  readProjectCodemodeInlineBudget,
  readProjectCodemodeMode,
  readProjectCodemodeOverride,
} from "../tools/codemode-settings.ts";
import { getGlobalSettingsPath } from "../tools/global-settings-file.ts";
import { readMcpHostInactive, withMcpStatuses } from "./status.ts";
import { loadPiSdkInternals } from "../sdk.ts";
import { freshFolderTrustBreadth, getProjectTrustStatus, hasTrustRelevantEntries } from "../extensions/project-trust.ts";
import { errorMessage } from "@pi-web-desktop/core/config/errors";

/** Whether a decision, exact or inherited, trusts the project; one that cannot be read does not. */
function projectTrustedByDecision(cwd: string, agentDir: string): boolean {
  try {
    return getProjectTrustStatus(cwd, agentDir).decision === true;
  } catch {
    return false;
  }
}

export interface ProjectMcpServers {
  file: McpConfigFileInfo;
  servers: McpServerInfo[];
}

/**
 * What a project's `.pi/mcp.json` declares, for the trust dialog: read as
 * `GET /api/mcp` reads it, from the file only and whether or not the project
 * is trusted. The global file is read too, only to tell which project entries
 * replace a global one of their name.
 */
export async function readProjectMcpServers(options: {
  agentDir: string;
  cwd: string;
  allowedRoots: Set<string>;
}): Promise<ProjectMcpServers> {
  const internals = await loadPiSdkInternals();
  const { files, servers } = readMcpServerConfigs({
    agentDir: options.agentDir,
    project: { cwd: options.cwd, allowedRoots: options.allowedRoots },
    internals: internals.ok ? internals : undefined,
    projectUntrusted: !projectTrustedByDecision(options.cwd, options.agentDir),
  });
  const file = files.find((info) => info.scope === "project");
  if (!file) throw new Error("the project file was not read");
  return { file, servers: servers.filter((server) => server.scope === "project") };
}

// ---------------------------------------------------------------------------
// GET /api/mcp
// ---------------------------------------------------------------------------

function mcpAvailability(
  environment: NodeJS.ProcessEnv,
  internals: Awaited<ReturnType<typeof loadPiSdkInternals>>,
  mcpSwitch: BuiltinExtensionSwitch | undefined,
): McpAvailability {
  if (isMcpDisabledByOperator(environment)) {
    return { available: false, reason: "operator-disabled", error: `${mcpDisableVariable(environment)} is set` };
  }
  if (!internals.ok) {
    return {
      available: false,
      reason: "internals-unavailable",
      error: "Pi Web cannot load the SDK's MCP modules",
      detail: internals.reason,
    };
  }
  if (mcpSwitch && !mcpSwitch.enabled) {
    return {
      available: false,
      reason: "builtin-disabled",
      error: "the extensions setting turns builtin:mcp off",
      ...(mcpSwitch.settingsPath ? { settingsPath: mcpSwitch.settingsPath } : {}),
    };
  }
  return { available: true };
}

/**
 * Code mode as a session would get it: the global preference, mode and inline
 * budget, the sandbox self-test and `-builtin:codemode` (both as the project's
 * sessions see it and as the global settings alone say), and, given
 * `trustedCwd`, the project settings that decide any of them there whatever
 * the global value.
 */
async function codemodeInfo(
  agentDir: string,
  codemodeSwitch: BuiltinExtensionSwitch | undefined,
  trustedCwd: string | undefined,
): Promise<McpCodemodeInfo> {
  const peek = await peekCodemodeSandbox();
  const sandbox: CodemodeSandboxStatus = !peek.checked
    ? { state: "not-checked" }
    : peek.available
      ? { state: "available" }
      : { state: "unavailable", error: peek.reason };
  const info: McpCodemodeInfo = { sandbox, builtinDisabled: codemodeSwitch?.enabled === false };
  if (codemodeSwitch?.settingsPath) info.builtinSettingsPath = codemodeSwitch.settingsPath;
  // What the global `extensions` alone say, which is what Always on, a global setting, depends on.
  const globalSwitch = codemodeSwitch?.global ?? codemodeSwitch;
  if (globalSwitch?.enabled === false) {
    info.globalBuiltinSettingsPath = globalSwitch.settingsPath ?? getGlobalSettingsPath(agentDir);
  }
  try {
    info.preference = await readCodemodePreference(getGlobalSettingsPath(agentDir));
  } catch (error) {
    info.preferenceError = errorMessage(error);
  }
  const projectOverride = trustedCwd === undefined ? undefined : readProjectCodemodeOverride(trustedCwd);
  if (projectOverride) info.projectOverride = projectOverride;
  // Read on its own: a malformed defaultTools leaves the codemode object readable, and the other way round.
  try {
    const settingsPath = getGlobalSettingsPath(agentDir);
    const { mode, inlineBudget } = await readCodemodeSettings(settingsPath);
    info.mode = { ...mode, settingsPath };
    const projectMode = trustedCwd === undefined ? undefined : readProjectCodemodeMode(trustedCwd);
    if (projectMode) info.mode.projectOverride = projectMode;
    info.inlineBudget = { ...inlineBudget, settingsPath, default: CODEMODE_INLINE_BUDGET_DEFAULT, max: CODEMODE_INLINE_BUDGET_MAX };
    const projectBudget = trustedCwd === undefined ? undefined : readProjectCodemodeInlineBudget(trustedCwd);
    if (projectBudget) info.inlineBudget.projectOverride = projectBudget;
  } catch (error) {
    info.modeError = errorMessage(error);
    info.inlineBudgetError = info.modeError;
  }
  return info;
}

function withHostInactive(cwd: string | undefined): Pick<McpResponse, "hostInactive"> {
  const hostInactive = readMcpHostInactive(cwd);
  return hostInactive ? { hostInactive } : {};
}

export interface McpOverviewOptions {
  agentDir: string;
  project?: { cwd: string; allowedRoots: Set<string> };
  environment?: NodeJS.ProcessEnv;
}

/**
 * Everything Settings › MCP shows, from files and process state only: whether
 * MCP and Code mode can run, the servers of both files with the last known
 * status of each (`runtime/pi/src/mcp/status.ts`, for the entry as the file holds it
 * now, from a test or an open session), an open session whose `/mcp` is
 * another extension's, and the project's trust, read fresh. A project that is
 * not trusted is listed too, with the command each entry would run, which is
 * the point: it can be checked before anyone trusts it.
 */
export async function readMcpOverview(options: McpOverviewOptions): Promise<McpResponse> {
  const { agentDir, project, environment = process.env } = options;
  const internals = await loadPiSdkInternals();
  let projectInfo: McpProjectInfo | undefined;
  if (project) {
    projectInfo = { cwd: project.cwd };
    try {
      projectInfo.trust = getProjectTrustStatus(project.cwd, agentDir);
    } catch (error) {
      projectInfo.trustError = errorMessage(error);
    }
    const trust = projectInfo.trust;
    // A fresh folder: adding a project server trusts it in the same step, unless that would trust too
    // much, or a link to nothing where the SDK looks would need trust later. The same checks, in the
    // same order, as trustFreshFolderAndWrite(), so the pane never offers a step the route refuses.
    if (trust && !trust.requiresTrust && trust.decision === null && trust.decisionError === undefined) {
      const breadth = freshFolderTrustBreadth(project.cwd, { agentDir, knownFolders: project.allowedRoots });
      projectInfo.trustFolder = breadth
        ? { allowed: false, reason: "trust-too-broad", breadth }
        : hasTrustRelevantEntries(project.cwd)
          ? { allowed: false, reason: "folder-not-fresh" }
          : { allowed: true };
    }
  }
  // Whether sessions load the project's settings, as `projectTrustReloadOptions()` decides when one
  // starts: a folder that requires trust only with a decision that trusts it, never while trust.json
  // cannot be read; one that requires none has no `.pi/settings.json`, which alone requires trust.
  const projectSettingsLoad = projectInfo?.trust?.trusted === true;
  let switches: Record<BuiltinExtensionName, BuiltinExtensionSwitch> | undefined;
  try {
    switches = await readBuiltinExtensionSwitches({
      agentDir,
      cwd: project?.cwd,
      projectTrusted: projectSettingsLoad,
    });
  } catch (error) {
    // A settings file that cannot be read leaves the built-ins as the session would find them: on.
    console.warn(`[pi-web] cannot read the extensions settings for Settings › MCP: ${errorMessage(error)}`);
  }
  const { files, servers } = readMcpServerConfigs({
    agentDir,
    project,
    internals: internals.ok ? internals : undefined,
    // The panel's rule for a project's servers being read (`trust.decision === true`).
    projectUntrusted: projectInfo?.trust?.decision !== true,
  });
  // A file whose servers are all listed: statuses of names it no longer defines can go.
  const listedFiles = files.filter((file) => !file.problems.some((item) => item.reason !== "auto-enable-codemode-invalid"));
  return {
    mcp: mcpAvailability(environment, internals, switches?.mcp),
    codemode: await codemodeInfo(agentDir, switches?.codemode, project && projectSettingsLoad ? project.cwd : undefined),
    files,
    servers: withMcpStatuses(servers, listedFiles),
    ...(switches?.["tool-search"].enabled === false
      ? { toolSearchDisabled: switches["tool-search"].settingsPath ? { settingsPath: switches["tool-search"].settingsPath } : {} }
      : {}),
    ...(projectInfo ? { project: projectInfo } : {}),
    ...withHostInactive(project?.cwd),
  };
}

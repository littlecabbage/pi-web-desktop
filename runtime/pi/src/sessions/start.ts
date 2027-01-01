import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { createAgentSessionFromServices, createAgentSessionServices, getAgentDir, initTheme, SessionManager, SettingsManager, type ModelRuntime } from "@earendil-works/pi-coding-agent";
import { existsSync } from "fs";
import { llamaCppExtension } from "../sdk.ts";
import { resolveVisibleModels, selectInitialModelScope } from "../models/model-scope.ts";
import { findDeferredModel, findDeferredStartupModel, rememberProviderModels } from "../models/deferred-provider-models.ts";
import {
  createProjectCommandBashExtension,
  createProjectCommandPowerShellExtension,
  createProjectCommandShellExtensions,
  preferUserBashExtension,
  preferUserPowerShellExtension,
  preferUserProjectCommandExtensions,
} from "../tools/project-command-env.ts";
import { getLatestModelChange } from "./session-reader.ts";
import { realPathOrResolved } from "@pi-web-desktop/core/security/paths";
import { getProjectTrustStatus, projectTrustReloadOptions } from "../extensions/project-trust.ts";
import type { SessionEntry } from "@pi-web-desktop/session-content/types";
import { createSessionEventBus } from "../extensions/event-bus.ts";
import {
  createSubagentExtension,
  preferPiWebSubagentExtension,
} from "../tools/subagent-extension.ts";
import {
  listSubagentProfiles,
  hasSubagentResourceSnapshot,
  readSubagentSessionResources,
  configuredPackageRoots,
  subagentExtensionLoaderOptions,
  subagentToolOptions,
} from "../tools/subagents.ts";
import {
  hasSideMetadata,
  readSideRelation,
  sideExecutableToolNames,
  sideRequestToolNames,
} from "./side.ts";
import { createSideChatToolPolicyExtension } from "../tools/side-tool-policy.ts";
import { isBuiltInSubagentsEnabled } from "../tools/subagent-settings.ts";
import { resolveShellTools } from "../tools/powershell-settings.ts";
import { CHAT_ONLY_RESOURCE_LOADER_OPTIONS, contextFilesSystemPrompt } from "../tools/chat-only.ts";
import { createExactSystemPromptExtension } from "../tools/exact-system-prompt.ts";
import { prepareGitBranchSource } from "../extensions/extension-frame.ts";
import {
  createPiWebBuiltinExtensions,
  createSideChatBuiltinExtensions,
  createSubagentCodemodeExtension,
  createSubagentMcpExtensions,
} from "../extensions/builtins.ts";
import { createReadOnlyMcpPolicyExtension, createSubagentMcpPolicyExtension } from "../mcp/read-only-policy.ts";
import { createSubagentSkillsBinding } from "../tools/subagent-skills.ts";
import { subagentPromptLoaderOptions } from "../tools/subagent-prompt.ts";
import { collectStartupIssues, limitStartupNotices } from "@pi-web-desktop/contracts/startup-issues";
import { appendSessionToolSelection, readSessionToolSelection } from "../tools/session-tool-selection.ts";
import {
  AgentSessionWrapper,
  SDK_DEFAULT_THINKING_LEVEL,
  chatOnlyExtensionModelError,
  resolveActiveToolNames,
  type RpcSessionStartOptions,
} from "./agent-session-wrapper.ts";
import { refusal } from "@pi-web-desktop/contracts/errors";
import type { SubagentController } from "../tools/subagent-runtime.ts";

interface StartRequest {
  sessionId: string;
  sessionFile: string;
  cwd?: string;
  options: RpcSessionStartOptions;
  requestedToolNames?: string[];
}

interface SessionHost {
  subagents: Pick<SubagentController, "extensionRuntime" | "settleDirectTurn">;
  openParentModelRuntime(entries: readonly SessionEntry[]): ModelRuntime | undefined;
  register(wrapper: AgentSessionWrapper, key: string): void;
  invalidateMissingSession(id: string): void;
  invalidatePreview(file: string): void;
  startNewSession(id: string, file: string, options: RpcSessionStartOptions): Promise<AgentSessionWrapper>;
  listeners(manager: SessionManager): {
    onAgentRunComplete(id: string, name: string | undefined, failed: boolean): void;
    onAwaitingInput(id: string, name: string | undefined, requestId: string, message: string): void;
  };
}

// Called under the registry's start lock. Register before waiting for readiness
// so an extension dialog during startup can already receive a reply.
export async function startAgentSession(
  { sessionId, sessionFile, cwd, options, requestedToolNames }: StartRequest,
  trackCwd: (cwd: string) => void,
  host: SessionHost,
): Promise<AgentSessionWrapper> {
  const { initialModel, allowInitialModelFallback, thinkingLevel } = options;
  let sessionManager: SessionManager;
  if (sessionFile) {
    // A shutdown hook can delete the file while this start waits for disposal.
    // SDK open() creates a fresh session for a missing path, so check after that wait.
    if (!existsSync(sessionFile)) {
      host.invalidateMissingSession(sessionId);
      throw refusal("Session not found", 404);
    }
    // Release the read-only preview before parsing a separate writable copy.
    // Existing readers keep their snapshot until they finish.
    host.invalidatePreview(sessionFile);
    sessionManager = SessionManager.open(sessionFile, undefined);
  } else {
    if (!cwd) throw new Error("cwd is required for a new session");
    sessionManager = SessionManager.create(cwd, undefined);
  }
  const sessionCwd = sessionManager.getCwd();
  const sessionEntries = sessionManager.getEntries();
  const hasPersistedSubagentSnapshot = sessionFile && hasSubagentResourceSnapshot(sessionEntries);
  const subagentResources = sessionFile
    ? readSubagentSessionResources(sessionEntries)
    : null;
  if (hasPersistedSubagentSnapshot && !subagentResources) {
    throw new Error("Invalid subagent resource snapshot");
  }
  // A child runs on its parent's model runtime, as at spawn (apps/server/src/services/agent/subagent-runtime.ts): the
  // parent's model may come from a provider only the parent's extensions registered. A child
  // whose parent is not open (after a restart) builds its own, as any session does.
  const parentModelRuntime = subagentResources
    ? options.parentModelRuntime ?? host.openParentModelRuntime(sessionEntries)
    : undefined;
  const persistedToolNames = subagentResources
    ? undefined
    : readSessionToolSelection(sessionEntries);
  const pinnedToolNames = subagentResources?.tools ?? persistedToolNames ?? requestedToolNames;
  if (!subagentResources && persistedToolNames === undefined && requestedToolNames !== undefined) {
    appendSessionToolSelection(sessionManager, requestedToolNames);
  }
  const subagentLoadsResources = Boolean(
    subagentResources?.loadExtensions || subagentResources?.loadSkills || subagentResources?.codemode || subagentResources?.mcp,
  );
  const chatOnly = pinnedToolNames?.length === 0 && !subagentLoadsResources;
  // A side chat (ADR 0007) starts as a normal session, or as Chat only, with fewer tools.
  const isSideChat = hasSideMetadata(sessionEntries);
  if (isSideChat && !readSideRelation(sessionEntries)) throw new Error("Invalid side chat metadata");
  const sideChatTools = isSideChat && !chatOnly;
  const sideSystemMessages = sideChatTools
    ? sessionManager.getBranch().flatMap((entry) => (
        entry.type === "message" && entry.message.role === "system" ? [entry.message] : []
      ))
    : [];
  const selectedToolNames = sideChatTools
    ? sideRequestToolNames(pinnedToolNames, sideSystemMessages)
    : pinnedToolNames;
  trackCwd(realPathOrResolved(sessionCwd));

  // Some extensions access the SDK's global theme even outside the terminal UI.
  if (!chatOnly) initTheme();
  const agentDir = getAgentDir();

  // Determine which tools to pass based on requested toolNames.
  // Since v0.68.0, session creation expects string[] tool names instead of Tool[] instances.
  // A subagent's tools come from its snapshot (subagentToolOptions() below).
  let toolsOption: string[] | undefined;
  if (!subagentResources && selectedToolNames !== undefined) {
    // toolNames === [] -> "all off" (an empty allow-list disables every tool).
    // Otherwise DO NOT pass a builtin-only allow-list: passing CODING_TOOL_NAMES
    // set allowedToolNames to coding builtins only, which filtered every
    // extension/package-provided tool (e.g. subagents, web access) out of the
    // tool registry — so they were unavailable in Pi Web sessions even though the
    // `pi` CLI keeps them. Leaving the allow-list unset lets the SDK register all
    // tools (and activate extension tools); we narrow the ACTIVE set below.
    toolsOption = selectedToolNames.length === 0 ? [] : undefined;
  }

  // Build services first so extension-registered providers are available
  // before the SDK restores the saved model from the session file.
  // Gate untrusted project extensions so opening a repository does not run
  // its .pi/extensions code automatically (see runtime/pi/src/extensions/project-trust.ts, #236).
  const trustReloadOptions = subagentResources
    ? subagentLoadsResources
      ? projectTrustReloadOptions(sessionCwd, agentDir)
      : undefined
    : chatOnly
      ? undefined
      : projectTrustReloadOptions(sessionCwd, agentDir);
  // Trusted only by the folder's decision, as `syncProjectTrust()` reads it: created trusted
  // by default, a session that resolves no trust on load (a subagent that loads no
  // resources, Chat only) read the project settings of a folder never trusted.
  const settingsManager = SettingsManager.create(sessionCwd, agentDir, {
    projectTrusted: getProjectTrustStatus(sessionCwd, agentDir).trusted,
  });
  // A side chat's allow-list is its parent's full tool list, so its request
  // matches the parent's and reuses the parent's prompt cache; what it may
  // run is cut to SIDE_TOOLS by the side tool policy extension below. Left
  // unset when the parent recorded no tools (older transcripts): pi's
  // default loadout then, which is what the parent ran.
  if (sideChatTools && selectedToolNames !== undefined && selectedToolNames.length > 0) {
    toolsOption = resolveShellTools(selectedToolNames, settingsManager.getDefaultTools());
  }
  // Chat-only sessions and subagents that replace Pi's prompt send an exact
  // system prompt. The prompt is resolved at prompt time through this inline
  // extension: it may read the session's context files, which exist only
  // after the session is created, so the getter is filled in below.
  const exactSystemPromptRef: { current?: () => string } = {};
  const exactSystemPromptExtension = createExactSystemPromptExtension(() => exactSystemPromptRef.current?.());
  // codemode, tool-search, and mcp, as the pi CLI loads them, and the host that decides
  // which MCP servers the session connects (ADR 0006).
  const builtins = subagentResources || chatOnly || sideChatTools
    ? undefined
    : await createPiWebBuiltinExtensions({ agentDir });
  // A side chat loads only `codemode`, where a normal session loads all three (ADR 0007).
  const sideBuiltins = sideChatTools ? await createSideChatBuiltinExtensions() : [];
  const subagentCodemode = subagentResources?.codemode
    ? await createSubagentCodemodeExtension({
        agentDir,
        cwd: sessionCwd,
        projectTrusted: () => settingsManager.isProjectTrusted(),
      })
    : undefined;
  const subagentMcp = subagentResources?.mcp
    ? await createSubagentMcpExtensions({
        agentDir,
        cwd: sessionCwd,
        projectTrusted: () => settingsManager.isProjectTrusted(),
        codemode: subagentResources.codemode === true,
      })
    : undefined;
  const subagentExactPrompt = subagentResources
    ? subagentResources.exactSystemPrompt
      ?? (chatOnly ? subagentResources.appendSystemPrompt[0] ?? "" : undefined)
    : undefined;
  const skillsBinding = subagentResources ? createSubagentSkillsBinding({
    loadSkills: subagentResources.loadSkills,
    skills: subagentResources.skills,
    exactSystemPrompt: subagentExactPrompt,
  }) : undefined;
  const subagentProjectCommandExtensions = subagentResources && !chatOnly
    ? createProjectCommandShellExtensions({
        cwd: sessionCwd,
        settings: settingsManager,
        tools: subagentResources.tools,
      })
    : [];
  const subagentExtensionFactories = [
    // A shared runtime has the provider already, from the parent's own load.
    ...(parentModelRuntime ? [] : [llamaCppExtension]),
    ...(subagentCodemode ? [subagentCodemode] : []),
    ...(subagentMcp && subagentResources
      ? [...subagentMcp.extensions, createSubagentMcpPolicyExtension(() => subagentResources)]
      : []),
    ...(skillsBinding?.loaderOptions.extensionFactories ?? []),
    ...subagentProjectCommandExtensions,
  ];
  const subagentBaseLoaderOptions = subagentResources
    ? subagentExtensionLoaderOptions(subagentResources, configuredPackageRoots(sessionCwd, agentDir, settingsManager))
    : undefined;
  const subagentExtensionsOverride = subagentBaseLoaderOptions && subagentProjectCommandExtensions.length > 0
    ? (base: Parameters<typeof preferUserProjectCommandExtensions>[0]) => preferUserProjectCommandExtensions(
        subagentBaseLoaderOptions.extensionsOverride ? subagentBaseLoaderOptions.extensionsOverride(base) : base,
      )
    : subagentBaseLoaderOptions?.extensionsOverride;
  const { eventBus, webPlugins } = createSessionEventBus();
  // Before any wrapper exists: an extension's footer reads the git branch as it is created.
  await prepareGitBranchSource();
  const services = await createAgentSessionServices({
    cwd: sessionCwd,
    agentDir,
    ...(parentModelRuntime ? { modelRuntime: parentModelRuntime } : {}),
    settingsManager,
    resourceLoaderOptions: {
      // The web plugin host hears this bus before any extension loads (ADR 0008).
      eventBus,
      ...(subagentResources
      ? {
          ...subagentBaseLoaderOptions,
          ...(subagentExtensionsOverride ? { extensionsOverride: subagentExtensionsOverride } : {}),
          ...skillsBinding!.loaderOptions,
          extensionFactories: subagentExtensionFactories,
          ...subagentPromptLoaderOptions({
            appendSystemPrompt: subagentResources.appendSystemPrompt,
            exactSystemPrompt: subagentExactPrompt,
          }),
        }
      : chatOnly
        ? { ...CHAT_ONLY_RESOURCE_LOADER_OPTIONS, extensionFactories: [exactSystemPromptExtension] }
      : {
          extensionFactories: [
            llamaCppExtension,
            ...(builtins?.extensions ?? sideBuiltins),
            createReadOnlyMcpPolicyExtension(),
            ...(sideChatTools
              ? [createSideChatToolPolicyExtension(resolveShellTools(
                  sideExecutableToolNames(pinnedToolNames, sideSystemMessages),
                  settingsManager.getDefaultTools(),
                ))]
              : []),
            createProjectCommandBashExtension({
              cwd: sessionCwd,
              settings: settingsManager,
            }),
            createProjectCommandPowerShellExtension({ cwd: sessionCwd }),
            createSubagentExtension(
              host.subagents.extensionRuntime,
              () => listSubagentProfiles(sessionCwd),
              isBuiltInSubagentsEnabled,
            ),
          ],
          extensionsOverride: (base) => preferUserPowerShellExtension(
            preferUserBashExtension(preferPiWebSubagentExtension(base)),
          ),
        }),
    },
    ...(trustReloadOptions ? { resourceLoaderReloadOptions: trustReloadOptions } : {}),
  });
  if (subagentResources?.codemode
    && !services.resourceLoader.getExtensions().extensions.some((extension) => extension.tools.has("codemode"))) {
    throw new Error("Code mode is unavailable: builtin:codemode was not registered");
  }
  const enabledModels = services.settingsManager.getEnabledModels();
  const scope = await resolveVisibleModels(services.modelRuntime, enabledModels);
  // A provider an extension registers only at session_start (runtime/pi/src/models/deferred-provider-models.ts)
  // has no model in this runtime yet: build on the default, switch once extensions are bound.
  const deferredInitialModel = initialModel && !services.modelRuntime.getModel(initialModel.provider, initialModel.modelId)
    ? findDeferredModel(services.modelRuntime, initialModel.provider, initialModel.modelId)
    : undefined;
  // Chat only loads no extensions, so that switch never comes: refuse the model the browser chose.
  if (chatOnly && deferredInitialModel && !allowInitialModelFallback) {
    throw chatOnlyExtensionModelError(deferredInitialModel.provider, deferredInitialModel.id);
  }
  // A model outside `enabledModels` is a valid explicit choice, as pi's --model with --models.
  const availableModels = await services.modelRuntime.getAvailable();
  const effectiveInitialModel = initialModel && !deferredInitialModel && (
    !allowInitialModelFallback
    || availableModels.some((model) => model.provider === initialModel.provider && model.id === initialModel.modelId)
  )
    ? initialModel
    : undefined;
  const defaultProvider = services.settingsManager.getDefaultProvider();
  const defaultModelId = services.settingsManager.getDefaultModel();
  const defaultModel = defaultProvider && defaultModelId
    ? { provider: defaultProvider, modelId: defaultModelId }
    : undefined;
  const branch = sessionManager.getBranch();
  // System messages carry the prompt and tool loadout, not a conversation.
  const hasExistingMessages = branch.some((entry) => entry.type === "message" && entry.message.role !== "system");
  const savedModel = hasExistingMessages
    ? getLatestModelChange(branch)
    : null;
  const restoredModel = savedModel
    ? services.modelRuntime.getModel(savedModel.provider, savedModel.modelId)
    : undefined;
  const initial = hasExistingMessages ? null : selectInitialModelScope(scope, {
      ...(effectiveInitialModel ? { requestedModel: effectiveInitialModel } : {}),
      ...(defaultModel ? { defaultModel } : {}),
      ...(thinkingLevel ? { thinkingLevel } : {}),
      availableModels,
    });
  const startupModel = restoredModel && services.modelRuntime.hasConfiguredAuth(restoredModel.provider)
    ? restoredModel
    : initial?.model;
  // A registered default the session starts on is in scope with deferred models counted too
  // (globs and exact entries only gain matches), unless the scope fell back to every model.
  const startsOnDefault = Boolean(initial?.model && defaultModel
    && initial.model.provider === defaultModel.provider && initial.model.id === defaultModel.modelId
    && (scope.scopedModels.length > 0 || !enabledModels?.some((pattern) => pattern.trim())));
  // pi's pick with deferred providers counted in, as /api/models shows it (#1240): a deferred
  // model asked for gets its enabledModels pin; with no usable model asked for, the browser shows
  // that pick and sends none, so a deferred pick is switched to as well.
  const deferredStartup = !hasExistingMessages && !chatOnly && (deferredInitialModel || (!effectiveInitialModel && !startsOnDefault))
    ? await findDeferredStartupModel(services.modelRuntime, enabledModels, deferredInitialModel
      ? { requestedModel: { provider: deferredInitialModel.provider, modelId: deferredInitialModel.id } }
      : defaultModel ? { defaultModel } : {})
    : undefined;
  const deferredModel = hasExistingMessages
    ? savedModel && !restoredModel
      ? findDeferredModel(services.modelRuntime, savedModel.provider, savedModel.modelId)
      : undefined
    : deferredInitialModel ?? deferredStartup?.model;
  // set_model applies the model's modelThinkingLevels entry, else defaultThinkingLevel, else keeps
  // the current level: the stand-in model's (clamped, or its own pin). Apply what pi's
  // createAgentSession gives this model at startup instead: a resumed session's last saved level,
  // else the default; a new one's requested level, else the model's enabledModels pin, its
  // modelThinkingLevels entry, else the default.
  const deferredThinkingLevel = !deferredModel
    ? undefined
    : hasExistingMessages
      ? (branch.findLast((entry) => entry.type === "thinking_level_change")?.thinkingLevel as ThinkingLevel | undefined)
        ?? services.settingsManager.getDefaultThinkingLevel()
        ?? SDK_DEFAULT_THINKING_LEVEL
      : thinkingLevel
        ?? deferredStartup?.thinkingLevelPin
        ?? services.settingsManager.getModelThinkingLevel(deferredModel.provider, deferredModel.id)
        ?? services.settingsManager.getDefaultThinkingLevel()
        ?? SDK_DEFAULT_THINKING_LEVEL;
  // The extension's model a Chat-only session wanted (saved, chosen or default); a prompt names
  // it when the session ended up with no model at all.
  const chatOnlyExtensionModel = chatOnly
    ? deferredModel ?? (!hasExistingMessages && defaultProvider && defaultModelId
      ? findDeferredModel(services.modelRuntime, defaultProvider, defaultModelId)
      : undefined)
    : undefined;
  const { session: inner, modelFallbackMessage } = await createAgentSessionFromServices({
    services,
    sessionManager,
    ...(startupModel ? { model: startupModel } : {}),
    ...(initial?.thinkingLevel ? { thinkingLevel: initial.thinkingLevel } : {}),
    ...(scope.scopedModels.length > 0 ? { scopedModels: [...scope.scopedModels] } : {}),
    ...(subagentResources
      ? subagentToolOptions(subagentResources)
      : toolsOption !== undefined ? { tools: toolsOption } : {}),
  });

  // A pinned selection replaces only the coding tools of the SDK's initial loadout, which
  // already holds the extension tools pi activates on registration and whatever
  // `defaultTools` names (such as `+codemode`), so installed extensions stay usable in
  // Pi Web just like in the `pi` CLI.
  if (!subagentResources && !chatOnly) {
    const initialToolNames = inner.getActiveToolNames();
    inner.setActiveToolsByName(
      resolveActiveToolNames(inner, selectedToolNames ?? initialToolNames, initialToolNames),
    );
  }

  skillsBinding?.setActiveToolsGetter(() => inner.getActiveToolNames());
  const exactSystemPrompt = subagentResources
    ? skillsBinding!.getExactSystemPrompt
    : chatOnly
      ? () => contextFilesSystemPrompt(inner.resourceLoader.getAgentsFiles().agentsFiles)
      : undefined;
  exactSystemPromptRef.current = exactSystemPrompt;
  const mcpHost = builtins?.mcpHost ?? subagentMcp?.mcpHost;
  const startupIssues = collectStartupIssues({
    diagnostics: services.diagnostics,
    modelsJsonError: services.modelRuntime.getError(),
    extensions: services.resourceLoader.getExtensions(),
  });
  for (const issue of startupIssues) console.warn(`[pi-web] session ${inner.sessionId}: ${issue.message}`);
  // pi's "Could not restore model X. Using Y" holds unless the deferred switch below reaches X.
  // Without any model (pi's placeholder) its text sends to /login, a TUI command, and the model
  // picker already says "No models".
  const builtOnModel = inner.model && services.modelRuntime.getModel(inner.model.provider, inner.model.id);
  const restoreFallback = builtOnModel ? modelFallbackMessage : undefined;
  let restoreFallbackReported = false;
  const reportRestoreFallback = () => {
    if (!restoreFallback || restoreFallbackReported) return;
    restoreFallbackReported = true;
    console.warn(`[pi-web] session ${inner.sessionId}: ${restoreFallback}`);
    wrapper.addStartupIssue({ type: "warning", message: restoreFallback });
  };
  // Inside the binding, not after it: a session_start dialog may hold the binding until the page
  // shows it, which it can only once the start has answered (#1678).
  const switchToDeferredModel = deferredModel && !chatOnly
    ? async () => {
      // A model picked while session_start ran stands.
      const target = wrapper.pendingStartupModel();
      if (!target) return;
      let restored = false;
      try {
        await wrapper.send({ type: "set_model", provider: target.provider, modelId: target.id });
        restored = true;
        if (target.thinkingLevel) await wrapper.send({ type: "set_thinking_level", level: target.thinkingLevel });
      } catch (error) {
        console.error(`[pi-web] could not switch to ${target.provider}/${target.id}:`, error instanceof Error ? error.message : error);
      }
      if (!restored) reportRestoreFallback();
    }
    : undefined;
  const wrapper = new AgentSessionWrapper(inner, {
    webPlugins,
    rememberWebCards: !chatOnly && !subagentResources && !isSideChat,
    exactSystemPrompt,
    chatOnly,
    ...host.listeners(inner.sessionManager),
    suppressCompletionNotifications: Boolean(subagentResources) || isSideChat,
    ...(subagentResources
      ? { onDirectTurnSettled: (aborted: boolean) => host.subagents.settleDirectTurn(inner.sessionId, aborted) }
      : {}),
    ...(mcpHost ? { mcpHost } : {}),
    ...(chatOnlyExtensionModel ? { chatOnlyExtensionModel } : {}),
    sideChat: isSideChat,
    // An extension command's ctx.newSession(): a session of its own, started as any other (#2155).
    ...(subagentResources || isSideChat || chatOnly
      ? {}
      : {
        startNewSession: host.startNewSession,
      }),
    // A subagent's or side chat's tab would say again what its parent's page said.
    ...(subagentResources || isSideChat ? {} : { startupIssues: limitStartupNotices(startupIssues) }),
    ...(switchToDeferredModel && deferredModel
      ? {
        afterSessionStart: switchToDeferredModel,
        deferredStartupModel: { provider: deferredModel.provider, id: deferredModel.id, thinkingLevel: deferredThinkingLevel },
      }
      : {}),
  });
  host.register(wrapper, sessionId);

  if (!switchToDeferredModel) reportRestoreFallback();
  if (!chatOnly) {
    // The start answers with the deferred model switched to, unless session_start waits on a dialog.
    if (switchToDeferredModel) await wrapper.waitForStateRead().catch(() => undefined);
    // Bound extensions may have registered providers a later model listing will not see. A
    // binding that failed never switched to the deferred model.
    void wrapper.waitUntilReady()
      .then(() => rememberProviderModels(inner.modelRuntime as ModelRuntime))
      .catch(() => reportRestoreFallback());
  }

  return wrapper;
}

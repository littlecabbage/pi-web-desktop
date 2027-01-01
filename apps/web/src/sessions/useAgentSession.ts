import type { ThinkingLevelOption } from "./useSessionModels";
import { useMemo } from "react";
import { messageRenderKeys } from "@web/sessions/stream/message-keys";
import type { UseAgentSessionOptions } from "./session-types";
import { useHistoryState } from "./history/useHistoryState";
import { useRunState } from "./lifecycle/useRunState";
import { useSessionBindings } from "./lifecycle/useSessionBindings";
import { useModelBindings } from "./lifecycle/useModelBindings";
import { useEventConnection } from "./stream/useEventConnection";
import { useSessionPreset } from "./preferences/useSessionPreset";
import { useHistoryDraft } from "./history/useHistoryDraft";
import { useSessionContext } from "./history/useSessionContext";
import { useSessionHistory } from "./history/useSessionHistory";
import { useNewSession } from "./lifecycle/useNewSession";
import { useSlashCommands } from "./commands/useSlashCommands";
import { useSendRecovery } from "./recovery/useSendRecovery";
import { useSessionReconciliation } from "./stream/useSessionReconciliation";
import { useAgentEvents } from "./stream/useAgentEvents";
import { usePromptCommands } from "./commands/usePromptCommands";
import { useBashCommands } from "./commands/useBashCommands";
import { useHistoryNavigation } from "./history/useHistoryNavigation";
import { useBuiltinCommands } from "./commands/useBuiltinCommands";
import { usePromptQueue } from "./queue/usePromptQueue";
import { useSessionLifecycle } from "./lifecycle/useSessionLifecycle";

export function useAgentSession(opts: UseAgentSessionOptions) {
  const isNew = opts.session === null && opts.newSessionCwd !== null;
  const scope = { ...opts, isNew, initialChoices: isNew ? opts.initialNewSessionChoices ?? null : null };
  const records = useHistoryState(scope);
  const run = useRunState();
  const bindings = useSessionBindings(scope, run);
  const selection = useModelBindings({ scope, records, run, bindings });
  const connection = useEventConnection({ scope, run, bindings, selection });
  const presets = useSessionPreset({ scope, run, bindings });
  const edits = useHistoryDraft({ scope, bindings, selection });
  const usage = useSessionContext({ scope, records, run, bindings, selection });
  const reads = useSessionHistory({ scope, records, run, bindings, selection, connection, presets, usage });
  const creation = useNewSession({ scope, run, bindings, selection });
  const slash = useSlashCommands({ run, bindings, selection, connection, reads, creation });
  const recovery = useSendRecovery({ scope, records, run, bindings, selection, connection, edits, reads });
  const reconciliation = useSessionReconciliation({ records, run, bindings, selection, usage, reads, recovery });
  useAgentEvents({
    scope, records, run, bindings, selection, connection, usage, reads, recovery, reconciliation,
  });
  const promptActions = usePromptCommands({
    scope, records, run, bindings, selection, connection, presets, edits, creation, recovery, reconciliation,
  });
  const bash = useBashCommands({ scope, run, bindings, connection, presets, edits, reads, creation, reconciliation });
  const navigation = useHistoryNavigation({ scope, records, run, bindings, selection, reads, creation, recovery });
  const builtin = useBuiltinCommands({
    scope, records, run, bindings, selection, usage, reads, creation, slash, recovery, reconciliation,
    navigation,
  });
  const queue = usePromptQueue({ run, bindings, selection, connection, presets, edits, reads, slash, recovery, bash });
  useSessionLifecycle({ scope, records, run, bindings, selection, connection, reads, slash, recovery, navigation });

  const {
    data, loading, error, activeLeafId, messages, activeToolResults, toolClocks, entryIds, messageKeyAliases,
    liveUserEntryIds, historyCursor, hasEarlierMessages, earlierTurnCount,
  } = records;
  const {
    streamingStore, agentRunning, bashRunning, pendingBash, toolPreset, retryInfo, contextUsage,
    forkingEntryId, isCompacting, compactError, compactResult, agentPhase, slashCommands, slashCommandsLoading,
    notices, addNotice, dismissNotice, setNoticePaused, queuedMessages,
  } = run;
  const {
    sessionIdRef, awaitsAnswer, extensionDialog, waitingExtensionDialogCount, waitingCustomUis,
    longLivedCustomUis, extensionStatuses, extensionWidgets, extensionFooter, extensionHeader, webCardWaits,
    webCardFallbacks, webCardsRevision, sendExtensionCustomInput, resizeExtensionCustomUi,
    resizeExtensionFooter, answerWebCard, messageWebCard, fallBackWebCard, commandSessionId, agentRunningRef,
    handleAgentEventRef,
  } = bindings;
  const {
    modelNames, modelList, modelsListed, modelError, modelScopeWarnings, isModelScopeActive, allModelList,
    modelThinkingLevels, modelThinkingLevelMaps, newSessionModel, newSessionThinkingLevel,
    newSessionDefaultModel, savedDefaultThinkingLevel, displayModel, displayThinkingLevel, modelSwitching,
    loadAllModels, handleModelChange, handleSetDefaultModel, handleThinkingLevelChange,
    handleSetDefaultThinkingLevel, missingCwd,
  } = selection;
  const { editEntryId, handleEditContent, cancelEdit } = edits;
  const { sessionStats } = usage;
  const { loadContext } = reads;
  const { loadSlashCommands, requestArgumentCompletions, respondToExtensionUi } = slash;
  const { handleSend } = promptActions;
  const { handleAbort } = bash;
  const {
    handleFork, forkIntoCwd, canForkMissingCwd, handleNavigate, handleCompact, dismissCompactError,
    startSideChat,
  } = navigation;
  const { handleBuiltinSlashCommand } = builtin;
  const {
    handleSteer, handlePromptWithStreamingBehavior, handleFollowUp, handleAbortCompaction, handleRecallQueue,
    handleToolPresetChange,
  } = queue;

  const thinkingLevel: ThinkingLevelOption = displayThinkingLevel ?? "auto";
  const messageKeys = useMemo(
    () => messageRenderKeys(entryIds, messages.length, messageKeyAliases),
    [entryIds, messages.length, messageKeyAliases],
  );

  return {
    history: {
      data, loading, error, activeLeafId, messages, entryIds, messageKeys, liveUserEntryIds, historyCursor,
      hasEarlierMessages, earlierTurnCount, loadContext,
    },
    runtime: {
      agentRunning, isNew, agentPhase, bashRunning, pendingBash, retryInfo, sessionIdRef, agentRunningRef,
      commandSessionId,
    },
    stream: { streamingStore, activeToolResults, toolClocks, handleAgentEventRef },
    model: {
      modelNames, modelList, modelsListed, modelError, modelScopeWarnings, isModelScopeActive, allModelList,
      modelThinkingLevels, modelThinkingLevelMaps, newSessionModel, thinkingLevel, displayModel,
      modelSwitching, isAutoModelSelection: isNew && newSessionModel === null,
      isAutoThinkingSelection: isNew && newSessionThinkingLevel === null, defaultModel: newSessionDefaultModel,
      savedDefaultThinkingLevel, handleModelChange, handleThinkingLevelChange, handleSetDefaultModel,
      handleSetDefaultThinkingLevel, loadAllModels,
    },
    context: {
      contextUsage, sessionStats, isCompacting, compactError, compactResult, handleCompact,
      handleAbortCompaction, dismissCompactError,
    },
    navigation: {
      missingCwd, canForkMissingCwd, forkingEntryId, handleFork, forkIntoCwd, handleNavigate, startSideChat,
    },
    prompt: {
      handleSend, handleAbort, editEntryId, handleEditContent,
      cancelEdit: editEntryId ? cancelEdit : undefined,
    },
    queue: {
      queuedMessages, handleSteer, handleFollowUp, handlePromptWithStreamingBehavior, handleRecallQueue,
    },
    commands: {
      toolPreset, slashCommands, slashCommandsLoading, handleBuiltinSlashCommand, handleToolPresetChange,
      loadSlashCommands, requestArgumentCompletions,
    },
    feedback: { notices, addNotice, dismissNotice, setNoticePaused },
    extensions: {
      awaitsAnswer, extensionDialog, waitingExtensionDialogCount, waitingCustomUis, longLivedCustomUis,
      extensionStatuses, extensionWidgets, extensionFooter, extensionHeader, respondToExtensionUi,
      sendExtensionCustomInput, resizeExtensionCustomUi, resizeExtensionFooter,
    },
    cards: {
      webCardWaits, webCardFallbacks, webCardsRevision, answerWebCard, messageWebCard, fallBackWebCard,
    },
  };
}

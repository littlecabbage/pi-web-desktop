import type {
  ComposerSubmission,
  ComposerModels,
  ComposerCompaction,
  ComposerReasoning,
  ComposerQueue,
  ComposerCommands,
  ComposerControls,
  ComposerDraft,
} from "./composer-types";
import { isHiddenRelation } from "@pi-web-desktop/contracts/session-family";
import { ChatInput } from "./ChatInput";
import type { Props } from "../chat-types";
import type { useChatSession } from "../useChatSession";
import type { useExtensionPanels } from "../extensions/useExtensionPanels";
import type { useForkActions } from "../side-chat/useForkActions";
import type { useChatUploads } from "./useChatUploads";
import type { useDisplayedTurns } from "../transcript/useDisplayedTurns";
import type { useTranscriptOverview } from "../transcript/useTranscriptOverview";

export function useSessionComposer({ props, chatSession, extensionPanels, forkActions, uploads, turns, overview }: {
  props: Props;
  chatSession: ReturnType<typeof useChatSession>;
  extensionPanels: ReturnType<typeof useExtensionPanels>;
  forkActions: ReturnType<typeof useForkActions>;
  uploads: ReturnType<typeof useChatUploads>;
  turns: ReturnType<typeof useDisplayedTurns>;
  overview: ReturnType<typeof useTranscriptOverview>;
}) {
  const {
    session, newSessionCwd, newSessionDraftKey, onStartPrompt, panel = false, onSideSession, chatInputRef,
    sessionStatsSlot, onOpenSettings, fileActive = false, activeFileName, onToggleTerminal, terminalOpen,
    soundEnabled = true, onSoundToggle, unlockAudio,
  } = props;
  const { scrollByPage, sessionBusy } = chatSession;
  const {
    history: { loading, error },
    runtime: { agentRunning, isNew, retryInfo, sessionIdRef },
    model: {
      modelNames, modelList, modelError, modelScopeWarnings, isModelScopeActive, allModelList,
      modelThinkingLevels, modelThinkingLevelMaps, thinkingLevel, displayModel: displayModelValue,
      modelSwitching, isAutoModelSelection, isAutoThinkingSelection, defaultModel, savedDefaultThinkingLevel,
      handleModelChange, handleThinkingLevelChange, handleSetDefaultModel, handleSetDefaultThinkingLevel,
      loadAllModels,
    },
    context: {
      isCompacting, compactError, compactResult, handleCompact, handleAbortCompaction, dismissCompactError,
    },
    navigation: { missingCwd, canForkMissingCwd },
    prompt: { handleSend, handleAbort },
    queue: {
      queuedMessages, handleSteer, handleFollowUp, handlePromptWithStreamingBehavior, handleRecallQueue,
    },
    commands: {
      toolPreset, slashCommands, slashCommandsLoading, handleBuiltinSlashCommand, loadSlashCommands,
      requestArgumentCompletions,
    },
    extensions: { awaitsAnswer, extensionDialog },
  } = chatSession.agent;
  const { extensionCustomUi, extensionUiWaiting } = extensionPanels;
  const { openForkPicker, askInSideChat } = forkActions;
  const { onAttachFiles } = uploads;
  const { inputHistory } = turns;
  const { isEmptyNew, offerProviders } = overview;

  const availableThinkingLevels = displayModelValue
    ? (modelThinkingLevels[`${displayModelValue.provider}:${displayModelValue.modelId}`] ?? null)
    : null;

  const currentThinkingLevelMap = displayModelValue
    ? (modelThinkingLevelMaps[`${displayModelValue.provider}:${displayModelValue.modelId}`] ?? null)
    : null;

  const submissionProps = {
    onSend: onStartPrompt ? (text, images) => { onStartPrompt(); return handleSend(text, images); } : handleSend,
    onAbort: handleAbort,
    onScrollTranscript: isEmptyNew || fileActive ? undefined : scrollByPage,
    onSideChat: onSideSession && !isHiddenRelation(session?.relation) ? askInSideChat : undefined,
    onSteer: agentRunning ? handleSteer : undefined,
    onFollowUp: agentRunning ? handleFollowUp : undefined,
    onPromptWithStreamingBehavior: agentRunning ? handlePromptWithStreamingBehavior : undefined,
    isStreaming: sessionBusy,
  } satisfies ComposerSubmission;
  const modelsProps = {
    model: displayModelValue,
    isAutoModelSelection,
    modelNames,
    modelList,
    modelError,
    missingCwd,
    onForkMissingCwd: canForkMissingCwd ? openForkPicker : undefined,
    modelScopeWarnings,
    allModelList,
    onLoadAllModels: isModelScopeActive ? loadAllModels : undefined,
    onModelChange: handleModelChange,
    modelSwitching,
    defaultModel,
    onSetDefaultModel: handleSetDefaultModel,
  } satisfies ComposerModels;
  const compactionProps = {
    onCompact: session || isNew ? handleCompact : undefined,
    onAbortCompaction: handleAbortCompaction,
    isCompacting,
    compactError,
    onDismissCompactError: dismissCompactError,
    compactResult,
  } satisfies ComposerCompaction;
  const reasoningProps = {
    toolPreset,
    thinkingLevel,
    isAutoThinkingSelection,
    onThinkingLevelChange: session || isNew ? handleThinkingLevelChange : undefined,
    availableThinkingLevels,
    thinkingLevelMap: currentThinkingLevelMap,
    savedDefaultThinkingLevel,
    onSetDefaultThinkingLevel: session || isNew ? handleSetDefaultThinkingLevel : undefined,
  } satisfies ComposerReasoning;
  const queueProps = {
    retryInfo,
    queuedMessages,
    inputHistory,
    onRecallQueue: handleRecallQueue,
  } satisfies ComposerQueue;
  const commandsProps = {
    slashCommands,
    slashCommandsLoading,
    onLoadSlashCommands: loadSlashCommands,
    onGetArgumentCompletions: requestArgumentCompletions,
    extensionUiOpen: Boolean(extensionDialog || extensionCustomUi),
    extensionUiWaiting,
    awaitsAnswer,
    onBuiltinCommand: handleBuiltinSlashCommand,
  } satisfies ComposerCommands;
  const controlsProps = {
    activeFileName,
    soundEnabled,
    onSoundToggle,
    onToggleTerminal: panel ? undefined : onToggleTerminal,
    terminalOpen,
    sessionStatsSlot: panel ? undefined : sessionStatsSlot,
    onAudioUnlock: unlockAudio,
  } satisfies ComposerControls;
  const draftProps = {
    draftKey: session?.id ?? newSessionDraftKey ?? undefined,
    sessionId: session?.id ?? sessionIdRef.current ?? undefined,
    onActionSettings: onOpenSettings,
    cwd: session?.cwd ?? newSessionCwd,
    onAttachFiles,
  } satisfies ComposerDraft;

  // Nothing can be sent without a model: while the providers show, they are the page's one step.
  const chatInputElement = loading || error || offerProviders ? null : (
    <ChatInput ref={chatInputRef}
      {...submissionProps}
      {...modelsProps}
      {...compactionProps}
      {...reasoningProps}
      {...queueProps}
      {...commandsProps}
      {...controlsProps}
      {...draftProps}
    />
  );

  return { chatInputElement };
}

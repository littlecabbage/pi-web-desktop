import React from "react";
import type { BuiltinSlashCommandResult, SlashCommandInfo } from "@web/sessions/commands/command-types";
import type { CompactResultInfo, QueuedMessages } from "@web/sessions/session-types";
import type { UserMessage } from "@pi-web-desktop/session-content/types";
import type { ChatDraftImage } from "@web/storage/draft-store";
import type { SessionReferenceTarget } from "@web/storage/session-reference-target";
import type { ToolPreset } from "@pi-web-desktop/contracts/tool-presets";
import type { AttachedImage } from "@web/chat/composer/composer-images";

export interface ComposerSubmission {
  onSend: (message: string, images?: AttachedImage[]) => void;
  onAbort: () => void;
  /** PageUp and PageDown scroll the transcript above; absent where none shows. */
  onScrollTranscript?: (direction: "up" | "down") => void;
  onSteer?: (message: string, images?: AttachedImage[]) => void;
  /** Sends the draft to a new side chat instead of the running agent. */
  onSideChat?: (message: string) => void;
  onFollowUp?: (message: string, images?: AttachedImage[]) => void;
  onPromptWithStreamingBehavior?: (message: string, behavior: "steer" | "followUp", images?: AttachedImage[]) => void;
  isStreaming: boolean;
  /** Text-only composer without the session controls or outer spacing. */
  compact?: boolean;
}

export interface ComposerModels {
  model?: { provider: string; modelId: string } | null;
  isAutoModelSelection?: boolean;
  modelNames?: Record<string, string>;
  modelList?: { id: string; name: string; provider: string; providerName?: string; input?: string[] }[];
  modelError?: string | null;
  /** The session's folder, when it no longer exists (moved or renamed): said instead of a model error (#1422). */
  missingCwd?: string | null;
  /** Fork the session into another folder: offered while `missingCwd` is shown and the session can be forked. */
  onForkMissingCwd?: () => void;
  /** Diagnostics from resolving `enabledModels`, e.g. a pattern that matched nothing. */
  modelScopeWarnings?: string[];
  /** Every available model, once loaded for the selector's "all" scope. */
  allModelList?: { id: string; name: string; provider: string; providerName?: string }[] | null;
  /** Set only while `enabledModels` narrows the list: loads `allModelList`. */
  onLoadAllModels?: () => void;
  onModelChange?: (provider: string, modelId: string) => void;
  modelSwitching?: boolean;
  /** The model new sessions start with, starred in the model selector. */
  defaultModel?: { provider: string; modelId: string } | null;
  /** Saves a model as the default for new sessions and selects it here. */
  onSetDefaultModel?: (provider: string, modelId: string) => void;
}

export interface ComposerCompaction {
  onCompact?: () => void;
  onAbortCompaction?: () => void;
  isCompacting?: boolean;
  compactError?: string | null;
  onDismissCompactError?: () => void;
  compactResult?: CompactResultInfo | null;
}

export interface ComposerReasoning {
  toolPreset?: ToolPreset;
  thinkingLevel?: "auto" | "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";
  /** New session has not committed a thinking level; the button still shows the resolved default. */
  isAutoThinkingSelection?: boolean;
  onThinkingLevelChange?: (level: "auto" | "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") => void;
  availableThinkingLevels?: string[] | null;
  thinkingLevelMap?: Record<string, string | null> | null;
  /** `defaultThinkingLevel` saved in settings, starred in the reasoning menu. */
  savedDefaultThinkingLevel?: string | null;
  /** Saves a reasoning level as the default for new sessions and selects it here. */
  onSetDefaultThinkingLevel?: (level: "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") => void;
}

export interface ComposerQueue {
  retryInfo?: { attempt: number; maxAttempts: number; errorMessage?: string } | null;
  queuedMessages?: QueuedMessages | null;
  inputHistory?: string[];
  onRecallQueue?: () => void;
}

export interface ComposerCommands {
  slashCommands?: SlashCommandInfo[];
  slashCommandsLoading?: boolean;
  /**
   * An extension's dialog or panel is open over the chat. Its layer sits under the composer's
   * menus, so the history, `/` and `@` menus hide meanwhile and come back once it closes: typing
   * `/` in a fresh composer is what shows a dialog session_start asks (#1678).
   */
  extensionUiOpen?: boolean;
  /**
   * An extension's dialog, panel or claimed web card waits on the person. Esc does not stop the
   * run meanwhile: as in pi's TUI, where the extension's UI holds the keys, Esc is that UI's. A
   * waiting card sits in the transcript, so unlike `extensionUiOpen` it leaves the menus alone.
   */
  extensionUiWaiting?: boolean;
  /**
   * An extension asked something the person has not answered: a dialog, or what a run waits for.
   * No message is steered or queued beside it. A panel a command opened (`/context`) asks nothing.
   */
  awaitsAnswer?: boolean;
  onLoadSlashCommands?: () => Promise<SlashCommandInfo[]> | SlashCommandInfo[];
  onGetArgumentCompletions?: (name: string, prefix: string, signal: AbortSignal) => Promise<Array<{ value: string; label: string; description?: string }> | null>;
  onBuiltinCommand?: (message: string) => Promise<BuiltinSlashCommandResult>;
}

export interface ComposerControls {
  soundEnabled?: boolean;
  onSoundToggle?: () => void;
  onToggleTerminal?: () => void;
  terminalOpen?: boolean;
  /** Compact session stats trigger shown inside the desktop composer toolbar. */
  sessionStatsSlot?: React.ReactNode;
  activeFileName?: string;
  onAudioUnlock?: () => void;
}

export interface ComposerDraft {
  draftKey?: string;
  sessionId?: string;
  onActionSettings?: (section: "personalization") => void;
  /** Session working directory — enables the @ file autocomplete menu */
  cwd?: string | null;
  /** Files picked with the attach button, handled like files dropped onto the chat. Without it the button takes images only. */
  onAttachFiles?: (files: File[]) => void;
}

export interface Props extends
  ComposerSubmission,
  ComposerModels,
  ComposerCompaction,
  ComposerReasoning,
  ComposerQueue,
  ComposerCommands,
  ComposerControls,
  ComposerDraft {}

export interface ChatInputHandle {
  insertText: (text: string) => void;
  /** Add a quoted session's chip: the sidebar's "Insert into chat", a dragged row, or the picker. */
  addSessionReference: (reference: SessionReferenceTarget) => void;
  /** An extension's `setEditorText()`: the draft becomes `text`, as pi's editor `setText()` does (undoable). */
  setText: (text: string) => void;
  /** An extension's `pasteToEditor()`: `text` at the caret as typed, like a paste. */
  pasteText: (text: string) => void;
  /** Insert at the caret as a paragraph of its own: a blockquote must start a line. */
  insertQuote: (text: string) => void;
  insertIfEmpty: (text: string) => void;
  replaceMessage: (message: UserMessage) => void;
  prependText: (text: string) => void;
  addImages: (files: File[]) => void;
  rekeyDraft: (previousKey: string, nextKey: string) => void;
  restoreSubmission: (text: string, images?: ChatDraftImage[], targetDraftKey?: string) => void;
  focus: () => void;
}

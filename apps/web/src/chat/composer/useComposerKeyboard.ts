import { useCallback, KeyboardEvent } from "react";
import { getMarkdownListIndentEdit } from "@web/chat/composer/markdown-list-continuation";
import { composerKeyAction } from "@web/chat/composer/composer-keys";
import { isInterruptKey } from "@web/platform/interrupt-key";
import { argumentCompletionSnapshotKey, argumentCompletionOwnsEscape, getArgumentCompletionTarget } from "@web/chat/composer/composer-argument-completion";
import { replaceTextareaRange, scrollTextareaCaretIntoView } from "@web/chat/composer/composer-textarea";
import type { Props } from "./composer-types";
import type { useComposerControls } from "./useComposerControls";
import type { useComposerDraft } from "./useComposerDraft";
import type { useCompletionState } from "./useCompletionState";
import type { useComposerSubmit } from "./useComposerSubmit";
import type { useMentionCompletion } from "./useMentionCompletion";
import type { useComposerActions } from "./useComposerActions";

export function useComposerKeyboard({ props, controls, draft, completion, submission, mentions, actions }: {
  props: Props;
  controls: ReturnType<typeof useComposerControls>;
  draft: ReturnType<typeof useComposerDraft>;
  completion: ReturnType<typeof useCompletionState>;
  submission: ReturnType<typeof useComposerSubmit>;
  mentions: ReturnType<typeof useMentionCompletion>;
  actions: ReturnType<typeof useComposerActions>;
}) {
  const {
    onAbort, onScrollTranscript, onSteer, onFollowUp, isStreaming, inputHistory = [], slashCommands,
    onGetArgumentCompletions, extensionUiOpen = false, extensionUiWaiting = false,
  } = props;
  const { isMobile, enterSendMode } = controls;
  const { value, textareaRef, isComposingRef, lastCompositionEndAtRef, draftKeyRef } = draft;
  const {
    argumentCompletions, argumentCompletionIndex, setArgumentCompletionIndex, atQuery, hashQuery,
    historyMenuOpen, setHistoryMenuOpen, historyActiveIndex, setHistoryActiveIndex, argumentCompletionAbortRef,
    argumentCompletionSnapshotRef, argumentCompletionRequestSnapshotRef, argumentCompletionSuppressedRef,
  } = completion;
  const {
    handleSend, slashQuery, displayedSlashCommands, slashActiveIndex, setSlashActiveIndex, closeSlashMenu,
    slashMenuOpen,
  } = submission;
  const {
    atMatches, atMenuOpen, atActiveIndex, setAtActiveIndex, closeAtMenu, hashMatches, hashActiveIndex,
    setHashActiveIndex, closeHashMenu, hashMenuOpen, applyHashCompletion, applyAtCompletion,
  } = mentions;
  const {
    invalidateArgumentCompletion, applyArgumentCompletion, applyHistoryInput, applySlashCommand, sendQueued,
    getNextSlashIndex,
  } = actions;

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      const nativeEvent = e.nativeEvent;
      const textarea = textareaRef.current;
      // The argument completion's snapshot of the draft and caret: whether the results shown
      // are for where the caret is now, and what Esc suppresses.
      const argumentSnapshot = () => textarea
        && argumentCompletionSnapshotKey(textarea.value, textarea.selectionStart, textarea.selectionEnd, draftKeyRef.current);
      const currentArgumentSnapshot = argumentSnapshot();
      const action = composerKeyAction({
        key: e.key,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        isInterrupt: isInterruptKey(nativeEvent),
        isComposing: isComposingRef.current || nativeEvent.isComposing || nativeEvent.keyCode === 229,
      }, {
        now: Date.now(),
        lastCompositionEndAt: lastCompositionEndAtRef.current,
        isMobile,
        enterSendMode,
        isStreaming,
        extensionUiOpen,
        extensionUiWaiting,
        canSteer: Boolean(onSteer),
        canFollowUp: Boolean(onFollowUp),
        canAbort: Boolean(onAbort),
        canScrollTranscript: Boolean(onScrollTranscript),
        draftScrolls: () => Boolean(textarea?.value && textarea.scrollHeight > textarea.clientHeight),
        argumentCompletionOwnsEscape: () => {
          const target = textarea && getArgumentCompletionTarget(textarea.value, textarea.selectionStart);
          const commandHasCompleter = target && onGetArgumentCompletions
            && slashCommands?.some((command) => command.name === target.commandName && command.source === "extension");
          const snapshot = currentArgumentSnapshot;
          return argumentCompletionOwnsEscape({
            visibleResults: Boolean(snapshot && argumentCompletionSnapshotRef.current === snapshot && argumentCompletions.length > 0),
            pendingRequest: Boolean(commandHasCompleter && argumentCompletionRequestSnapshotRef.current === snapshot && argumentCompletionAbortRef.current),
            snapshot,
            suppressedSnapshot: argumentCompletionSuppressedRef.current,
          });
        },
        argumentCompletions: {
          open: true,
          index: argumentCompletionIndex,
          items: currentArgumentSnapshot && argumentCompletionSnapshotRef.current === currentArgumentSnapshot ? argumentCompletions : [],
        },
        history: { open: historyMenuOpen, index: historyActiveIndex, items: inputHistory },
        slash: { open: slashMenuOpen && slashQuery !== null, selected: displayedSlashCommands[slashActiveIndex] },
        at: { open: atMenuOpen && atQuery !== null, index: atActiveIndex, items: atMatches },
        hash: { open: hashMenuOpen && hashQuery !== null, index: hashActiveIndex, items: hashMatches },
        value,
      });
      if (action.type === "native") {
        // Tab nests the Markdown list items the selection touches; anywhere
        // else the key keeps its native focus move. Shift+Tab moves them back
        // out one level. The menus above have already taken their keys.
        const composingNow = isComposingRef.current || nativeEvent.isComposing || nativeEvent.keyCode === 229;
        if (e.key === "Tab" && !composingNow && !extensionUiOpen && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const ta = e.currentTarget;
          const indentEdit = getMarkdownListIndentEdit(
            ta.value,
            ta.selectionStart,
            ta.selectionEnd,
            e.shiftKey ? "outdent" : "indent",
          );
          if (indentEdit) {
            e.preventDefault();
            replaceTextareaRange(ta, indentEdit.start, indentEdit.end, indentEdit.text);
            ta.setSelectionRange(indentEdit.selectionStart, indentEdit.selectionEnd);
            scrollTextareaCaretIntoView(ta);
          }
        }
        return;
      }
      e.preventDefault();
      switch (action.type) {
        case "prevent":
          return;
        case "dismissArgumentCompletion":
          if (currentArgumentSnapshot) argumentCompletionSuppressedRef.current = currentArgumentSnapshot;
          invalidateArgumentCompletion();
          return;
        case "selectArgumentCompletion":
          setArgumentCompletionIndex(action.index);
          return;
        case "applyArgumentCompletion":
          applyArgumentCompletion(argumentCompletions[action.index]);
          return;
        case "selectHistory":
          setHistoryActiveIndex(action.index);
          return;
        case "closeHistory":
          setHistoryMenuOpen(false);
          return;
        case "applyHistory":
          applyHistoryInput(inputHistory[action.index]);
          return;
        case "openHistory":
          closeSlashMenu();
          closeAtMenu();
          closeHashMenu();
          setHistoryActiveIndex(inputHistory.length - 1);
          setHistoryMenuOpen(true);
          return;
        case "moveSlash":
          setSlashActiveIndex(getNextSlashIndex(action.direction));
          return;
        case "closeSlash":
          closeSlashMenu();
          return;
        case "applySlash":
          applySlashCommand(displayedSlashCommands[slashActiveIndex]);
          return;
        case "sendSlash":
          closeSlashMenu();
          void handleSend();
          return;
        case "selectAt":
          setAtActiveIndex(action.index);
          return;
        case "closeAt":
          closeAtMenu();
          return;
        case "applyAt":
          applyAtCompletion(atMatches[action.index]);
          return;
        case "selectHash":
          setHashActiveIndex(action.index);
          return;
        case "closeHash":
          closeHashMenu();
          return;
        case "applyHash":
          void applyHashCompletion(hashMatches[action.index]);
          return;
        case "scrollTranscript":
          onScrollTranscript?.(action.direction);
          return;
        case "abort":
          onAbort?.();
          return;
        case "queue":
          sendQueued(action.mode);
          return;
        case "send":
          void handleSend();
          return;
      }
    },
    [isMobile, enterSendMode, isStreaming, onSteer, onFollowUp, onAbort, onScrollTranscript, extensionUiOpen, extensionUiWaiting, argumentCompletions, argumentCompletionIndex, applyArgumentCompletion, onGetArgumentCompletions, slashCommands, invalidateArgumentCompletion, slashMenuOpen, slashQuery, displayedSlashCommands, slashActiveIndex, applySlashCommand, sendQueued, handleSend, getNextSlashIndex, atMenuOpen, atQuery, atMatches, atActiveIndex, applyAtCompletion, hashMenuOpen, hashQuery, hashMatches, hashActiveIndex, applyHashCompletion, historyMenuOpen, inputHistory, historyActiveIndex, applyHistoryInput, value, closeSlashMenu, closeAtMenu, closeHashMenu, setSlashActiveIndex, setAtActiveIndex, setHashActiveIndex, argumentCompletionAbortRef, argumentCompletionRequestSnapshotRef, argumentCompletionSnapshotRef, argumentCompletionSuppressedRef, draftKeyRef, isComposingRef, lastCompositionEndAtRef, setArgumentCompletionIndex, setHistoryActiveIndex, setHistoryMenuOpen, textareaRef]
  );

  return { handleKeyDown };
}

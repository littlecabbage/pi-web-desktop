import { useCallback, useEffect } from "react";
import { withSessionReferences } from "@web/storage/session-reference-target";
import { queueDraft } from "@web/chat/composer/composer-send";
import {
  argumentCompletionSnapshotKey,
  argumentCompletionIsSuppressed,
  ownsArgumentCompletionRequest,
  getArgumentCompletionTarget,
  replaceArgumentCompletion,
} from "@web/chat/composer/composer-argument-completion";
import { autoGrowTextarea, scrollTextareaCaretIntoView } from "@web/chat/composer/composer-textarea";
import { SlashCommandPaletteItem } from "@web/chat/composer/composer-slash-commands";
import type { Props } from "./composer-types";
import type { useComposerDraft } from "./useComposerDraft";
import type { useCompletionState } from "./useCompletionState";
import type { useComposerAttachments } from "./useComposerAttachments";
import type { useComposerSubmit } from "./useComposerSubmit";

export function useComposerActions({ props, draft, completion, media, submission }: {
  props: Props;
  draft: ReturnType<typeof useComposerDraft>;
  completion: ReturnType<typeof useCompletionState>;
  media: ReturnType<typeof useComposerAttachments>;
  submission: ReturnType<typeof useComposerSubmit>;
}) {
  const {
    onSteer, onSideChat, onFollowUp, slashCommands, onGetArgumentCompletions, extensionUiOpen = false,
    onBuiltinCommand, onAudioUnlock, onPromptWithStreamingBehavior, draftKey,
  } = props;
  const {
    value, setValue, attachedImages, textareaRef, isComposingRef, draftKeyRef, attachedReferencesRef,
  } = draft;
  const {
    setArgumentCompletions, argumentCompletionsRef, setArgumentCompletionIndex, argumentCaretRevision,
    setArgumentCaretRevision, setAtQuery, setHashQuery, setHistoryMenuOpen, setHistoryActiveIndex,
    argumentCompletionRequestRef, argumentCompletionAbortRef, argumentCompletionSnapshotRef,
    argumentCompletionRequestSnapshotRef, argumentCompletionSuppressedRef, slashItemRefs,
  } = completion;
  const { clearInput } = media;
  const {
    runBuiltinCommand, handleSend, displayedSlashCommands, slashActiveIndex, closeSlashMenu, holdsMessages,
  } = submission;

  const invalidateArgumentCompletion = useCallback(() => {
    argumentCompletionRequestRef.current += 1;
    argumentCompletionAbortRef.current?.abort();
    argumentCompletionAbortRef.current = null;
    argumentCompletionRequestSnapshotRef.current = null;
    argumentCompletionSnapshotRef.current = null;
    setArgumentCompletions([]);
    setArgumentCaretRevision((revision) => revision + 1);
  }, [argumentCompletionAbortRef, argumentCompletionRequestRef, argumentCompletionRequestSnapshotRef, argumentCompletionSnapshotRef, setArgumentCaretRevision, setArgumentCompletions]);

  useEffect(() => {
    const textarea = textareaRef.current;
    // Runs after every keystroke. Set state only when there is something to
    // clear: a new [] each time queues a normal-priority render that fast key
    // events never let finish, and after 50 keystroke commits with it waiting
    // React throws "Maximum update depth exceeded" from the next onChange,
    // which loses that keystroke's character.
    if (argumentCompletionsRef.current.length > 0) setArgumentCompletions([]);
    argumentCompletionSnapshotRef.current = null;
    argumentCompletionAbortRef.current?.abort();
    argumentCompletionAbortRef.current = null;
    argumentCompletionRequestSnapshotRef.current = null;
    if (!onGetArgumentCompletions || !draftKey || extensionUiOpen || isComposingRef.current || !textarea) return;
    const snapshot = argumentCompletionSnapshotKey(value, textarea.selectionStart, textarea.selectionEnd, draftKey);
    if (argumentCompletionIsSuppressed(snapshot, argumentCompletionSuppressedRef.current) || textarea.selectionStart !== textarea.selectionEnd) return;
    const target = getArgumentCompletionTarget(value, textarea.selectionStart);
    if (!target || !slashCommands?.some((command) => command.name === target.commandName && command.source === "extension")) return;
    const requestId = ++argumentCompletionRequestRef.current;
    const controller = new AbortController();
    argumentCompletionAbortRef.current = controller;
    argumentCompletionRequestSnapshotRef.current = snapshot;
    const timer = window.setTimeout(() => {
      onGetArgumentCompletions(target.commandName, target.prefix, controller.signal).then((items) => {
        const current = textareaRef.current;
        const currentSnapshot = current && argumentCompletionSnapshotKey(current.value, current.selectionStart, current.selectionEnd, draftKeyRef.current);
        const isCurrentRequest = ownsArgumentCompletionRequest(
          requestId,
          argumentCompletionRequestRef.current,
          controller,
          argumentCompletionAbortRef.current,
        );
        if (isCurrentRequest) {
          argumentCompletionRequestSnapshotRef.current = null;
          argumentCompletionAbortRef.current = null;
        }
        if (!isCurrentRequest || controller.signal.aborted || isComposingRef.current || currentSnapshot !== snapshot) return;
        argumentCompletionSnapshotRef.current = snapshot;
        setArgumentCompletions(items ?? []);
        setArgumentCompletionIndex(0);
      }).catch(() => {
        const isCurrentRequest = ownsArgumentCompletionRequest(
          requestId,
          argumentCompletionRequestRef.current,
          controller,
          argumentCompletionAbortRef.current,
        );
        if (isCurrentRequest) {
          argumentCompletionRequestSnapshotRef.current = null;
          argumentCompletionAbortRef.current = null;
        }
        if (isCurrentRequest && !controller.signal.aborted) setArgumentCompletions([]);
      });
    }, 100);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      if (argumentCompletionAbortRef.current === controller) {
        argumentCompletionAbortRef.current = null;
        argumentCompletionRequestSnapshotRef.current = null;
      }
    };
  }, [value, draftKey, slashCommands, onGetArgumentCompletions, extensionUiOpen, argumentCaretRevision, argumentCompletionAbortRef, argumentCompletionRequestRef, argumentCompletionRequestSnapshotRef, argumentCompletionSnapshotRef, argumentCompletionSuppressedRef, argumentCompletionsRef, draftKeyRef, isComposingRef, setArgumentCompletionIndex, setArgumentCompletions, textareaRef]);

  const applyArgumentCompletion = useCallback((item: { value: string; label: string; description?: string }) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const caret = textarea.selectionStart;
    const snapshot = argumentCompletionSnapshotKey(textarea.value, caret, textarea.selectionEnd, draftKeyRef.current);
    if (argumentCompletionSnapshotRef.current !== snapshot || caret !== textarea.selectionEnd) return;
    const target = getArgumentCompletionTarget(textarea.value, caret);
    if (!target) return;
    replaceArgumentCompletion(textarea, target, item.value, draftKeyRef.current, (snapshot) => {
      argumentCompletionSuppressedRef.current = snapshot;
    });
    setValue(textarea.value);
    setArgumentCompletions([]);
    requestAnimationFrame(() => {
      textarea.focus();
      autoGrowTextarea(textarea);
    });
  }, [argumentCompletionSnapshotRef, argumentCompletionSuppressedRef, draftKeyRef, setArgumentCompletions, setValue, textareaRef]);

  const applyHistoryInput = useCallback((text: string) => {
    setValue(text);
    setHistoryMenuOpen(false);
    setHistoryActiveIndex(0);
    setAtQuery(null);
    setHashQuery(null);
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(text.length, text.length);
      autoGrowTextarea(ta);
      scrollTextareaCaretIntoView(ta);
    });
  }, [setAtQuery, setHashQuery, setHistoryActiveIndex, setHistoryMenuOpen, setValue, textareaRef]);

  const applySlashCommand = useCallback((command: SlashCommandPaletteItem) => {
    const nextValue = `/${command.name} `;
    setValue(nextValue);
    closeSlashMenu();
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(nextValue.length, nextValue.length);
      autoGrowTextarea(ta);
    });
  }, [closeSlashMenu, setValue, textareaRef]);

  const sendToSideChat = useCallback(() => {
    const text = value.trim();
    if (!text || attachedImages.length || !onSideChat) return;
    clearInput();
    onSideChat(withSessionReferences(text, attachedReferencesRef.current));
  }, [value, attachedImages, onSideChat, clearInput, attachedReferencesRef]);

  const sendQueued = useCallback((mode: "steer" | "followup") => queueDraft(mode, {
    value,
    attachedImages,
    attachedReferencesRef,
    onAudioUnlock,
    runBuiltinCommand,
    clearInput,
    handleSend,
    onBuiltinCommand,
    onPromptWithStreamingBehavior,
    onSteer,
    onFollowUp,
    awaitsAnswer: holdsMessages,
  }), [value, attachedImages, onBuiltinCommand, onPromptWithStreamingBehavior, onSteer, onFollowUp, holdsMessages, clearInput, onAudioUnlock, runBuiltinCommand, handleSend, attachedReferencesRef]);

  const getNextSlashIndex = useCallback((direction: "up" | "down" | "left" | "right") => {
    const lastIndex = displayedSlashCommands.length - 1;
    if (lastIndex < 0) return 0;

    if (direction === "left") return Math.max(0, slashActiveIndex - 1);
    if (direction === "right") return Math.min(lastIndex, slashActiveIndex + 1);

    const currentNode = slashItemRefs.current[slashActiveIndex];
    if (!currentNode) {
      return direction === "down"
        ? Math.min(lastIndex, slashActiveIndex + 1)
        : Math.max(0, slashActiveIndex - 1);
    }

    const currentRect = currentNode.getBoundingClientRect();
    const currentX = currentRect.left + currentRect.width / 2;
    const currentY = currentRect.top + currentRect.height / 2;
    let bestIndex = -1;
    let bestScore = Number.POSITIVE_INFINITY;

    for (let index = 0; index <= lastIndex; index += 1) {
      if (index === slashActiveIndex) continue;
      const node = slashItemRefs.current[index];
      if (!node) continue;
      const rect = node.getBoundingClientRect();
      const candidateY = rect.top + rect.height / 2;
      const verticalDelta = candidateY - currentY;
      if (direction === "down" ? verticalDelta <= 4 : verticalDelta >= -4) continue;

      const candidateX = rect.left + rect.width / 2;
      const score = Math.abs(verticalDelta) * 1000 + Math.abs(candidateX - currentX);
      if (score < bestScore) {
        bestIndex = index;
        bestScore = score;
      }
    }

    if (bestIndex >= 0) return bestIndex;
    return direction === "down"
      ? Math.min(lastIndex, slashActiveIndex + 1)
      : Math.max(0, slashActiveIndex - 1);
  }, [displayedSlashCommands.length, slashActiveIndex, slashItemRefs]);

  return {
    invalidateArgumentCompletion, applyArgumentCompletion, applyHistoryInput, applySlashCommand, sendQueued,
    getNextSlashIndex, sendToSideChat,
  };
}

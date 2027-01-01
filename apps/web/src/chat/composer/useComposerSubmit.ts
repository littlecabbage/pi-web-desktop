import React, { useCallback, useEffect, useLayoutEffect } from "react";
import { holdStoredDraft } from "@web/storage/draft-store";
import { getMarkdownListContinuation } from "@web/chat/composer/markdown-list-continuation";
import { showCompletionMenu } from "@web/chat/composer/composer-menus";
import { builtinCommandFocusEffect, runLockedBuiltinCommand, sendDraft } from "@web/chat/composer/composer-send";
import { useTokenMenu } from "@web/chat/composer/useTokenMenu";
import { autoGrowTextarea } from "@web/chat/composer/composer-textarea";
import { BUILTIN_SLASH_COMMANDS, filterSlashCommands, buildSlashCommandLayout } from "@web/chat/composer/composer-slash-commands";
import type { Props } from "./composer-types";
import { stacksComposerLayout } from "./composer-layout";
import { modelSupportsImageInput } from "./composer-model";
import type { useComposerControls } from "./useComposerControls";
import type { useComposerDraft } from "./useComposerDraft";
import type { useCompletionState } from "./useCompletionState";
import type { useComposerAttachments } from "./useComposerAttachments";

export function useComposerSubmit({ props, controls, draft, completion, media }: {
  props: Props;
  controls: ReturnType<typeof useComposerControls>;
  draft: ReturnType<typeof useComposerDraft>;
  completion: ReturnType<typeof useCompletionState>;
  media: ReturnType<typeof useComposerAttachments>;
}) {
  const {
    onSend, isStreaming, model, modelList, slashCommands, slashCommandsLoading, awaitsAnswer = false,
    onBuiltinCommand, onAudioUnlock, compact = false,
  } = props;
  const {
    t, fontSize, uiFontFamily, uiWeight, isMobile, builtinCommandPending, setBuiltinCommandPending,
    builtinCommandPendingRef, builtinCommandFocusRef,
  } = controls;
  const {
    value, attachedImages, attachedReferences, imageWarningDismissed, setImageWarningDismissed, textareaRef,
    isComposingRef, draftKeyRef, valueRef, attachedImagesRef, attachedReferencesRef,
  } = draft;
  const { atQuery, skillDormancy } = completion;
  const { clearInput } = media;

  const resizeTextarea = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (ta.value) autoGrowTextarea(ta);
    else {
      ta.style.height = "auto";
      ta.style.overflowY = "hidden";
    }
  }, [textareaRef]);

  useLayoutEffect(resizeTextarea, [value, fontSize, uiFontFamily, uiWeight, resizeTextarea]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    let previousWidth = -1;
    const observer = new ResizeObserver(([entry]) => {
      // Height updates also notify the observer; remeasure on width changes,
      // and when a lower cap (a shorter viewport, a phone keyboard) clipped
      // text the last fit had shown without a scrollbar.
      const clipped = Boolean(ta.value) && ta.style.overflowY === "hidden" && ta.scrollHeight > ta.clientHeight;
      if (entry.contentRect.width === previousWidth && !clipped) return;
      previousWidth = entry.contentRect.width;
      resizeTextarea();
    });
    observer.observe(ta);
    // The cap follows the viewport's height, so a taller window lets a capped
    // draft grow again.
    window.addEventListener("resize", resizeTextarea);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resizeTextarea);
    };
  }, [resizeTextarea, textareaRef]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    // Shift+Enter on desktop, Enter on mobile keyboards: every newline the
    // textarea inserts arrives here, while IME confirmations and sends do not.
    // The new item and the numbers it shifts further down are one undoable edit.
    const continueList = (event: InputEvent) => {
      if (event.inputType !== "insertLineBreak" || !event.cancelable || event.defaultPrevented) return;
      if (event.isComposing || isComposingRef.current) return;
      const { selectionStart, selectionEnd } = ta;
      const edit = getMarkdownListContinuation(ta.value, selectionStart, selectionEnd);
      if (!edit) return;
      ta.setSelectionRange(edit.start, edit.end);
      if (!document.execCommand(edit.text ? "insertText" : "delete", false, edit.text)) {
        ta.setSelectionRange(selectionStart, selectionEnd);
        return; // The browser can still perform the original edit.
      }
      event.preventDefault();
      ta.setSelectionRange(edit.caret, edit.caret);
    };
    ta.addEventListener("beforeinput", continueList);
    return () => ta.removeEventListener("beforeinput", continueList);
  }, [isComposingRef, textareaRef]);

  useLayoutEffect(() => builtinCommandFocusEffect(builtinCommandPending, builtinCommandFocusRef), [builtinCommandPending, builtinCommandFocusRef]);

  const runBuiltinCommand = useCallback((msg: string): Promise<boolean> => runLockedBuiltinCommand(msg, {
    attachedImageCount: attachedImages.length,
    onBuiltinCommand,
    builtinCommandPendingRef,
    setBuiltinCommandPending,
    builtinCommandFocusRef,
    textareaRef,
    draftKeyRef,
    valueRef,
    attachedImagesRef,
    clearInput,
    holdStoredDraft,
  }), [attachedImages.length, clearInput, onBuiltinCommand, attachedImagesRef, builtinCommandFocusRef, builtinCommandPendingRef, draftKeyRef, setBuiltinCommandPending, textareaRef, valueRef]);

  const handleSend = useCallback(() => sendDraft({
    value,
    attachedImages,
    attachedReferencesRef,
    onAudioUnlock,
    isStreaming,
    runBuiltinCommand,
    clearInput,
    onSend,
  }), [value, attachedImages, isStreaming, runBuiltinCommand, onSend, clearInput, onAudioUnlock, attachedReferencesRef]);

  // `/Users/` from the @ menu starts the draft with a slash while that menu goes on inside it.
  const slashQuery = !compact && !atQuery?.folder && value.startsWith("/") && !/\s/.test(value.slice(1))
    ? value.slice(1).toLowerCase()
    : null;

  const filteredSlashCommands = (() => {
    if (slashQuery === null) return [];
    const builtinCommands = isStreaming
      ? BUILTIN_SLASH_COMMANDS.filter((command) => command.availableWhileStreaming)
      : BUILTIN_SLASH_COMMANDS;
    const commands = [...builtinCommands, ...(slashCommands ?? [])];
    return filterSlashCommands(commands, slashQuery, t);
  })();

  const {
    commands: displayedSlashCommands,
    groups: groupedSlashCommands,
  } = buildSlashCommandLayout(filteredSlashCommands, skillDormancy, slashQuery ?? "");
  const {
    open: slashTokenOpen, index: slashActiveIndex, select: setSlashActiveIndex, close: closeSlashMenu,
  } = useTokenMenu(slashQuery, displayedSlashCommands.length);
  const slashMenuOpen = slashTokenOpen && showCompletionMenu(slashQuery, displayedSlashCommands.length, slashCommandsLoading);

  const slashCommandCountLabel = filteredSlashCommands.length === 1
    ? t(slashQuery ? "chat.match" : "chat.command")
    : t(slashQuery ? "chat.matches" : "chat.commands", { count: filteredSlashCommands.length });
  const hasInputText = Boolean(value.trim());
  const holdsMessages = isStreaming && awaitsAnswer;
  const canQueueStreamingMessage = !holdsMessages && (hasInputText || attachedImages.length > 0 || attachedReferences.length > 0);
  const stackedComposer = stacksComposerLayout(compact, isMobile, isStreaming);
  // A phone has no Esc, and its controls strip is folded (and gone with the
  // keyboard up), so its Stop sits in the run's row instead.
  const stopInRunRow = stackedComposer && !compact;
  // Beside Stop the run's labels may not fit the line (Russian at 360px, most
  // languages at 320px): a button then gives way, and its label wraps out of the
  // one line it shows, leaving the icon.
  const runButtonFit: React.CSSProperties = stopInRunRow
    ? { flexWrap: "wrap", justifyContent: "center", height: 36, minWidth: 38, padding: "0 12px", overflow: "hidden", whiteSpace: "nowrap" }
    : { padding: "7px 12px" };
  const runIconHeight = stopInRunRow ? 34 : 12;
  // Warn when images are attached but the selected model is known not to accept
  // image input (#584), including a resolved default. Unknown models stay silent.
  const showImageUnsupportedWarning = (
    attachedImages.length > 0
    && !modelSupportsImageInput(model, modelList)
    && !imageWarningDismissed
  );
  useEffect(() => {
    if (attachedImages.length === 0) setImageWarningDismissed(false);
  }, [attachedImages.length, setImageWarningDismissed]);

  return {
    runBuiltinCommand, handleSend, displayedSlashCommands, slashActiveIndex, closeSlashMenu, holdsMessages,
    slashQuery, setSlashActiveIndex, slashMenuOpen, slashTokenOpen, filteredSlashCommands,
    groupedSlashCommands, slashCommandCountLabel, canQueueStreamingMessage, stackedComposer, stopInRunRow,
    runButtonFit, runIconHeight, showImageUnsupportedWarning,
  };
}

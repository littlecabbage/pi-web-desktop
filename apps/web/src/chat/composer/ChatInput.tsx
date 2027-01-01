import { ComposerActions } from "@web/component-host/ComposerActions";
import React, { memo, forwardRef } from "react";
import { COMPOSER_MAX_HEIGHT } from "@web/chat/composer/composer-textarea";
import type { Props, ChatInputHandle } from "./composer-types";
import { useComposerControls } from "./useComposerControls";
import { useComposerDraft } from "./useComposerDraft";
import { useCompletionState } from "./useCompletionState";
import { useComposerAttachments } from "./useComposerAttachments";
import { useComposerHandle } from "./useComposerHandle";
import { useComposerSubmit } from "./useComposerSubmit";
import { useMentionCompletion } from "./useMentionCompletion";
import { useComposerActions } from "./useComposerActions";
import { useComposerKeyboard } from "./useComposerKeyboard";
import { useComposerEditor } from "./useComposerEditor";
import { useComposerToolbar } from "./useComposerToolbar";
import { ComposerNotices } from "./ComposerNotices";
import { ComposerQueue } from "./ComposerQueue";
import { RunNotices } from "./RunNotices";
import { ComposerAttachments } from "./ComposerAttachments";
import { HistoryMenu } from "./menus/HistoryMenu";
import { ArgumentMenu } from "./menus/ArgumentMenu";
import { SlashCommandMenu } from "./menus/SlashCommandMenu";
import { FileMentionMenu } from "./menus/FileMentionMenu";
import { SessionMentionMenu } from "./menus/SessionMentionMenu";
import { ComposerToolbar } from "./ComposerToolbar";

// Memoized: its props hold still while a reply streams or a tool runs, and the
// chat around it re-renders through both.
export const ChatInput = memo(forwardRef<ChatInputHandle, Props>(function ChatInput(props: Props, ref) {
  const controls = useComposerControls(props);
  const draft = useComposerDraft(props);
  const completion = useCompletionState(props, draft);
  const media = useComposerAttachments({ props, controls, draft, completion });
  const inputBridge = useComposerHandle({ ref, draft, completion, media });
  const submission = useComposerSubmit({ props, controls, draft, completion, media });
  const mentions = useMentionCompletion({ props, draft, completion, inputBridge });
  const actions = useComposerActions({ props, draft, completion, media, submission });
  const keyboard = useComposerKeyboard({ props, controls, draft, completion, submission, mentions, actions });
  const editor = useComposerEditor({ props, draft, completion, media, submission, mentions });
  const toolbar = useComposerToolbar({ props, controls, draft, completion, submission });

  const {
    onAbort, onSteer, onSideChat, onFollowUp, isStreaming, model, missingCwd, modelSwitching, isCompacting,
    toolPreset, slashCommands, slashCommandsLoading, extensionUiOpen = false, extensionUiWaiting = false,
    awaitsAnswer = false, activeFileName, draftKey, sessionId, onActionSettings, cwd, onAttachFiles,
    compact = false,
  } = props;
  const { t, isMobile, touchRows, enterSendMode, builtinCommandPending } = controls;
  const {
    value, setValue, attachedImages, bashMode, bashExcluded, textareaRef, composerHost, setComposerHost,
    fileInputRef, isComposingRef, lastCompositionEndAtRef, valueRef,
  } = draft;
  const {
    historyMenuOpen, setHistoryMenuOpen, argumentCompletionSuppressedRef, argumentCompletionVisible,
  } = completion;
  const { handleFilePick } = media;
  const { inputHandle } = inputBridge;
  const {
    slashMenuOpen, holdsMessages, canQueueStreamingMessage, stackedComposer, stopInRunRow, runButtonFit,
    runIconHeight,
  } = submission;
  const { updateAtQuery, updateHashQuery, atMenuOpen, hashMenuOpen } = mentions;
  const { invalidateArgumentCompletion, sendToSideChat, sendQueued } = actions;
  const { handleKeyDown } = keyboard;
  const {
    currentRevision, revision, invalidateSnapshot, attachments, isCurrent, handleInput, handlePaste,
  } = editor;
  const { sendButton } = toolbar;

  return (
    <fieldset
      disabled={builtinCommandPending}
      aria-busy={builtinCommandPending}
      className={compact ? undefined : "chat-input-shell"}
      style={{
        // Never taller than the chat: a short window shrinks the queue first (#1428).
        ...(compact ? { flexShrink: 0 } : { display: "flex", flexDirection: "column", minHeight: 0 }),
        minWidth: 0,
        margin: 0,
        border: 0,
        background: "transparent",
        // A padding shorthand would reset paddingRight when touchRows changes on resize.
        paddingTop: compact || touchRows ? 0 : 8,
        paddingBottom: compact ? 0 : touchRows ? 8 : 22,
        paddingLeft: compact ? 0 : 16,
        // Match the transcript's padding, optional rail and measured scrollbar gutter (#1991).
        paddingRight: compact ? 0 : `calc(16px + var(--chat-rail-width, 0px) + var(--chat-scrollbar, 0px))`,
        opacity: builtinCommandPending ? 0.5 : 1,
        transition: "opacity 0.15s",
      }}
    >
      {/* Hidden file input. No `capture`: phones still offer the photo library and camera. */}
      {!compact && <input
        ref={fileInputRef}
        type="file"
        accept={onAttachFiles ? undefined : "image/*"}
        multiple
        style={{ display: "none" }}
        onChange={handleFilePick}
      />}
      <div style={{ ...(compact ? undefined : { display: "flex", flexDirection: "column", minHeight: 0, width: "100%" }), maxWidth: "var(--chat-content-max-width, 740px)", margin: "0 auto" }}>
        <ComposerNotices props={props} controls={controls} draft={draft} submission={submission} />
        <ComposerQueue props={props} controls={controls} />
        <RunNotices props={props} controls={controls} toolbar={toolbar} />
        <ComposerAttachments controls={controls} draft={draft} media={media} />

        <div className={compact ? undefined : "chat-input-card"}
          data-queued={isStreaming && !bashMode && (onSteer || onFollowUp) ? true : undefined}>
        <div ref={setComposerHost} style={{ position: "relative", minWidth: 0 }}>
          <HistoryMenu props={props} controls={controls} completion={completion} actions={actions} />
          <ArgumentMenu
            props={props} controls={controls} completion={completion} submission={submission}
            actions={actions}
           />
          <SlashCommandMenu
            props={props} controls={controls} completion={completion} submission={submission}
            actions={actions}
           />
          <FileMentionMenu props={props} controls={controls} completion={completion} mentions={mentions} />
          <SessionMentionMenu props={props} controls={controls} completion={completion} mentions={mentions} />
          <div
            className={stackedComposer ? undefined : "chat-composer-row"}
            style={{
              minWidth: 0,
              display: "flex",
              flexDirection: stackedComposer && !stopInRunRow ? "column" : "row",
              // The draft takes a whole line; Stop and the run's buttons wrap to the next.
              flexWrap: stopInRunRow ? "wrap" : undefined,
              gap: 8,
              alignItems: stackedComposer ? "stretch" : "center",
            } as React.CSSProperties}
          >
          <textarea
            ref={textareaRef}
            className="chat-input-textarea"
            dir="auto"
            aria-label={compact ? t("chat.askInSideChat") : undefined}
            value={value}
            onChange={(e) => {
              valueRef.current = e.target.value;
              argumentCompletionSuppressedRef.current = null;
              invalidateArgumentCompletion();
              setValue(e.target.value);
              setHistoryMenuOpen(false);
              updateAtQuery(e.target.value, e.target.selectionStart);
              updateHashQuery(e.target.value, e.target.selectionStart);
            }}
            onSelect={(e) => {
              const el = e.currentTarget;
              invalidateArgumentCompletion();
              updateAtQuery(el.value, el.selectionStart);
              updateHashQuery(el.value, el.selectionStart);
            }}
            onKeyDown={handleKeyDown}
            onCompositionStart={() => {
              isComposingRef.current = true;
              invalidateSnapshot();
              invalidateArgumentCompletion();
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false;
              invalidateSnapshot();
              argumentCompletionSuppressedRef.current = null;
              lastCompositionEndAtRef.current = Date.now();
              const el = e.currentTarget;
              setValue(el.value);
              invalidateArgumentCompletion();
              updateAtQuery(el.value, el.selectionStart);
              updateHashQuery(el.value, el.selectionStart);
            }}
            onInput={handleInput}
            onPaste={handlePaste}
            placeholder={
              isCompacting
                ? t("chat.compactingPlaceholder")
                : holdsMessages ? t("chat.waitingForAnswer")
                : isStreaming && (onSteer || onFollowUp)
                ? t("chat.steerPlaceholder")
                : isStreaming ? t("chat.agentPlaceholder")
                : activeFileName ? t("chat.filePlaceholder", { name: activeFileName })
                : t("chat.messagePlaceholder")
            }
            rows={1}
            style={{
              flex: stackedComposer ? "none" : 1,
              minWidth: 0,
              width: "100%",
              background: "none",
              border: "none",
              outline: "none",
              resize: "none",
              color: "var(--text)",
              fontSize: "var(--chat-content-font-size, 15px)",
              lineHeight: 1.6,
              fontFamily: "inherit",
              minHeight: compact ? 96 : 24,
              maxHeight: COMPOSER_MAX_HEIGHT,
              overflowX: "hidden",
              overflowY: "hidden",
            }}
          />

          {stopInRunRow && (
            // At the row's start: when the run ends the row goes and Send comes back at
            // its end, so a second tap on Stop cannot send the draft.
            <button
              type="button"
              onClick={onAbort}
              title={t("chat.stopAgent")}
              aria-label={t("chat.stop")}
              style={{
                flexShrink: 0,
                marginInlineEnd: "auto",
                width: 44,
                display: "grid", placeItems: "center",
                padding: 0,
                background: "rgba(239,68,68,0.08)",
                border: "1px solid rgba(239,68,68,0.3)",
                borderRadius: 8,
                color: "var(--danger)",
                cursor: "pointer",
              }}
            >
              <svg width="12" height="12" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                <rect x="1.5" y="1.5" width="7" height="7" rx="1.5" fill="currentColor" />
              </svg>
            </button>
          )}
          {!compact && composerHost && cwd && value.trim() && (
            <ComposerActions revision={revision}
              host={composerHost} draft={value} draftKey={draftKey} cwd={cwd} sessionId={sessionId}
              model={model} modelSwitching={modelSwitching} chatOnly={toolPreset === "none"}
              commands={slashCommands} commandsLoading={slashCommandsLoading} attachments={attachments}
              blocked={isComposingRef.current || builtinCommandPending || extensionUiOpen || extensionUiWaiting || awaitsAnswer || !!missingCwd
                || historyMenuOpen || argumentCompletionVisible || slashMenuOpen || atMenuOpen || hashMenuOpen}
              mobile={isMobile} isCurrent={isCurrent} isEditor={(target) => target === textareaRef.current}
              focus={() => textareaRef.current?.focus()}
              replace={(text) => {
                if (!isCurrent()) return null;
                inputHandle.setText(text);
                return currentRevision.current;
              }}
              openSettings={onActionSettings && (() => onActionSettings("personalization"))}
            />
          )}
          {isStreaming && !bashMode ? (
            <div
              style={{
                display: "flex", alignItems: "stretch", gap: 6, alignSelf: "flex-end",
                ...(stopInRunRow ? { flex: "1 1 0", minWidth: 0, justifyContent: "flex-end" } : { flexShrink: 0 }),
              }}
            >
              {onSideChat && (
                <button
                  type="button"
                  onClick={sendToSideChat}
                  disabled={!value.trim() || attachedImages.length > 0}
                  title={t("chat.sideChatHint")}
                  aria-label={t("chat.sideChat")}
                  className={`bg-transparent ${value.trim() && !attachedImages.length ? "cursor-pointer text-text-muted hover:bg-bg-hover hover:text-text" : "cursor-not-allowed text-text-dim"}`}
                  style={{
                    flexShrink: 0,
                    width: 38,
                    display: "grid", placeItems: "center",
                    padding: 0,
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                  }}
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 12a8 8 0 0 1-8 8H5.5a2 2 0 0 1-1.4-3.4A8 8 0 1 1 21 12z" /><path d="M13 8.5v7M9.5 12h7" />
                  </svg>
                </button>
              )}
              {onSteer && (
                <button
                  onClick={() => sendQueued("steer")}
                  disabled={!canQueueStreamingMessage}
                  title={holdsMessages ? t("chat.waitingForAnswer") : t("chat.steerHint")}
                  aria-label={t("chat.steer")}
                  style={{
                    display: "flex", alignItems: "center", gap: 5,
                    ...runButtonFit,
                    background: canQueueStreamingMessage ? "rgba(234,179,8,0.12)" : "none",
                    border: "1px solid rgba(234,179,8,0.35)",
                    borderRadius: 8,
                    color: canQueueStreamingMessage ? "rgba(180,130,0,1)" : "var(--text-dim)",
                    cursor: canQueueStreamingMessage ? "pointer" : "not-allowed",
                    fontSize: 13, fontWeight: 600, letterSpacing: "-0.01em",
                  }}
                >
                  <svg width="12" height={runIconHeight} viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 1 L9 5 L5 9" /><line x1="1" y1="5" x2="9" y2="5" />
                  </svg>
                  <span className="chat-composer-run-label">{t("chat.steer")}</span>
                </button>
              )}
              {onFollowUp && (
                <button
                  onClick={() => sendQueued("followup")}
                  disabled={!canQueueStreamingMessage}
                  title={holdsMessages
                    ? t("chat.waitingForAnswer")
                    : `${t("chat.followUpHint")} (${enterSendMode === "ctrlEnter" ? "Ctrl/Cmd+" : ""}Alt/Option+Enter)`}
                  aria-label={t("chat.followUp")}
                  aria-keyshortcuts={enterSendMode === "ctrlEnter" ? "Control+Alt+Enter Meta+Alt+Enter" : "Alt+Enter"}
                  style={{
                    display: "flex", alignItems: "center", gap: 5,
                    ...runButtonFit,
                    background: canQueueStreamingMessage ? "rgba(129,140,248,0.12)" : "none",
                    border: "1px solid rgba(129,140,248,0.35)",
                    borderRadius: 8,
                    color: canQueueStreamingMessage ? "rgba(99,102,241,1)" : "var(--text-dim)",
                    cursor: canQueueStreamingMessage ? "pointer" : "not-allowed",
                    fontSize: 13, fontWeight: 600, letterSpacing: "-0.01em",
                  }}
                >
                  <svg width="12" height={runIconHeight} viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="5" y1="1" x2="5" y2="6" /><polyline points="2.5 3.5 5 1 7.5 3.5" />
                    <line x1="2" y1="9" x2="8" y2="9" />
                  </svg>
                  <span className="chat-composer-run-label">{t("chat.followUp")}</span>
                </button>
              )}
            </div>
          ) : (
            (touchRows || compact) && sendButton
          )}
          </div>
        </div>

        {/* Bash mode status label */}
        {bashMode && (
          <div className="text-xs px-2 py-1" style={{ color: bashExcluded ? "var(--text-muted)" : "var(--accent)", marginTop: 4 }}>
             {t("chat.shell")} · {bashExcluded ? t("chat.outputLocal") : t("chat.outputModel")}
          </div>
        )}

        <ComposerToolbar
          props={props} controls={controls} draft={draft} submission={submission} editor={editor}
          toolbar={toolbar}
         />
        </div>
      </div>
    </fieldset>
  );
}));

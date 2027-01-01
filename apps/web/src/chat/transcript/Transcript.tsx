import { SIDE_BOUNDARY_MESSAGE_TYPE } from "@pi-web-desktop/contracts/session-family";
import { Fragment, type ReactNode } from "react";
import type { AgentMessage, AssistantContentBlock, AssistantMessage } from "@pi-web-desktop/session-content/types";
import {
  collapsesProcessDetails,
  countToolCallBlocks,
  getDisplayableAssistantBlocks,
  hasAssistantAnswer,
  hasTurnRef,
  isHiddenCustomMessage,
  isHiddenMessage,
  sumCost,
} from "@pi-web-desktop/session-content/message-display";
import { extractTurnWrittenFiles, type WrittenFile } from "@web/chat/messages/turn-written-files";
import { getFinalAnswerViews, keepWrittenFiles } from "@web/chat/messages/turn-views";
import { getTurnDurationMs } from "@web/sessions/stream/turn-duration";
import { MessageView } from "../messages/MessageView";
import { EntryLabelMark } from "../EntryLabel";
import { ExtensionHeader } from "../extensions/ExtensionStatusBar";
import { getTranscriptNotices, summarizeCacheMisses } from "@pi-web-desktop/contracts/transcript-notices";
import { TranscriptNoticeLines } from "@web/chat/notices/TranscriptNotices";
import { getVisibleRenderWindow } from "@web/sessions/history/chat-lazy-load";
import { findFinalAssistantIndex } from "./turns";
import { ProcessDetailsGroup } from "./ProcessDetailsGroup";
import { SideChatDivider } from "../side-chat/SideChatDivider";
import type { Props } from "../chat-types";
import type { useChatSession } from "../useChatSession";
import type { useForkActions } from "../side-chat/useForkActions";
import type { useTranscriptHistory } from "./useTranscriptHistory";
import type { useDisplayedTurns } from "./useDisplayedTurns";
import type { useTranscriptOverview } from "./useTranscriptOverview";
import type { useCardContext } from "../extensions/useCardContext";

export function Transcript({ props, chatSession, forkActions, historyView, turns, overview, cards }: {
  props: Props;
  chatSession: ReturnType<typeof useChatSession>;
  forkActions: ReturnType<typeof useForkActions>;
  historyView: ReturnType<typeof useTranscriptHistory>;
  turns: ReturnType<typeof useDisplayedTurns>;
  overview: ReturnType<typeof useTranscriptOverview>;
  cards: ReturnType<typeof useCardContext>;
}) {
  const { session, onOpenFile, onOpenSubagent } = props;
  const { t, lastUserMsgRef, isStreaming, sessionBusy } = chatSession;
  const {
    history: { messages, entryIds, messageKeys, liveUserEntryIds, hasEarlierMessages },
    runtime: { isNew, bashRunning, sessionIdRef },
    stream: { toolClocks },
    model: { modelNames },
    context: { isCompacting, compactError, handleCompact },
    navigation: { forkingEntryId },
    prompt: { editEntryId, handleEditContent, cancelEdit },
    extensions: { extensionHeader },
  } = chatSession.agent;
  const { forkFromMessage } = forkActions;
  const {
    visibleCount, setSentinel, attachTranscriptRows, sideHistory, toggleSideContext, pendingSearchScroll,
    searchBlock,
  } = historyView;
  const { turnAnchors, messageLabels, toolResultsMap, finalAnswerViewCache } = turns;
  const { messageRefs } = overview;
  const { messageCwd } = cards;
  return (
    <>
      {/* An extension's header stands where pi's does: above the session's first message. */}
      {!hasEarlierMessages && !sideHistory.collapsed && <ExtensionHeader lines={extensionHeader} />}
      {(() => {
        const displayOffset = sideHistory.displayOffset;
        const isAnchor = (idx: number) => idx >= displayOffset && Boolean(turnAnchors[idx - displayOffset]);
        let lastUserIdx = -1;
        for (let i = messages.length - 1; i >= displayOffset; i--) {
          if (messages[i].role === "user" && !isHiddenMessage(messages[i])) { lastUserIdx = i; break; }
        }
        // Anchor for live-tail detection. A compaction summary or subagent
        // completion can sit after the last user message and own the
        // still-streaming segment. lastUserIdx stays the scroll target.
        let lastAnchorIdx = -1;
        for (let i = messages.length - 1; i >= displayOffset; i--) {
          if (isAnchor(i)) { lastAnchorIdx = i; break; }
        }

        const visibleRefIndexByMessage = new Map<number, number>();
        let refIdx = 0;
        for (let idx = displayOffset; idx < messages.length; idx++) {
          if (hasTurnRef(messages[idx], isAnchor(idx))) {
            visibleRefIndexByMessage.set(idx, refIdx++);
          }
        }

        const attachVisibleRef = (idx: number, refIndex: number) => (el: HTMLDivElement | null) => {
          messageRefs.current[refIndex] = el;
          if (idx === lastUserIdx) { (lastUserMsgRef as { current: HTMLDivElement | null }).current = el; }
        };

        const renderMessage = (idx: number, options: { attachRef?: boolean; keyPrefix?: string; messageOverride?: AgentMessage; showTimestamp?: boolean; writtenFiles?: WrittenFile[]; recoverTruncation?: boolean; turnDurationMs?: number; withNotices?: boolean; withLabels?: boolean } = {}): ReactNode => {
          const msg = options.messageOverride ?? messages[idx];
          if (msg.role === "custom" && msg.customType === SIDE_BOUNDARY_MESSAGE_TYPE) {
            return (
              <SideChatDivider
                key="side-chat-divider"
                hasInherited={sideHistory.hasInherited}
                expanded={!sideHistory.collapsed}
                onToggle={toggleSideContext}
              />
            );
          }
          if (isHiddenMessage(msg)) return null;
          // pi's notices.* (#1265): read from the stored message, not a turn view's copy.
          const notices = options.withNotices === false ? [] : getTranscriptNotices(messages[idx]);
          const isVisible = hasTurnRef(msg, isAnchor(idx));
          const currentRefIdx = visibleRefIndexByMessage.get(idx);
          const keyPrefix = options.keyPrefix ?? "message";
          // Not the entry id alone: a message sent or streamed in this run
          // gets its id only when the file is read again (#1184).
          const messageKey = messageKeys[idx];
          let showTimestamp = false;
          if (msg.role === "assistant") {
            showTimestamp = true;
            for (let j = idx + 1; j < messages.length; j++) {
              if (isAnchor(j)) break;
              if (messages[j].role === "assistant") { showTimestamp = false; break; }
            }
            // Hide on the currently-streaming tail (the streaming bubble owns the live timestamp)
            if (showTimestamp && isStreaming && idx === messages.length - 1) {
              showTimestamp = false;
            }
          }
          if (options.showTimestamp !== undefined) showTimestamp = options.showTimestamp;
          // A prompt sent during the run: its entry id, for New session only (#1746).
          const liveEntryId = entryIds[idx] === undefined ? liveUserEntryIds.get(messages[idx]) : undefined;
          const view = (
            <MessageView
              key={`${keyPrefix}-view-${messageKey}`}
              message={msg}
              toolResults={toolResultsMap}
              toolClocks={toolClocks}
              modelNames={modelNames}
              cwd={messageCwd}
              onOpenFile={onOpenFile}
              onOpenSubagent={onOpenSubagent}
              entryId={entryIds[idx]}
              searchBlock={entryIds[idx] === pendingSearchScroll?.entryId ? searchBlock : undefined}
              onFork={bashRunning || isNew ? undefined : forkFromMessage}
              forkEntryId={liveEntryId}
              forking={forkingEntryId === (entryIds[idx] ?? liveEntryId)}
              onEditContent={sessionBusy ? undefined : handleEditContent}
              onCancelEdit={cancelEdit}
              isEditing={editEntryId === entryIds[idx]}
              showTimestamp={showTimestamp}
              prevTimestamp={idx > 0 ? (messages[idx - 1] as AgentMessage & { timestamp?: number }).timestamp : undefined}
              sessionId={session?.id ?? sessionIdRef.current ?? undefined}
              writtenFiles={options.writtenFiles}
              turnDurationMs={options.turnDurationMs}
              onCompact={options.recoverTruncation ? handleCompact : undefined}
              isCompacting={options.recoverTruncation ? isCompacting : undefined}
              compactError={options.recoverTruncation ? compactError : undefined}
            />
          );
          const noticeLines = notices.length > 0 ? <TranscriptNoticeLines key={`${keyPrefix}-notices-${messageKey}`} notices={notices} /> : null;
          const labels = options.withLabels === false ? undefined : messageLabels?.[idx];
          const labelMark = labels ? <EntryLabelMark key={`${keyPrefix}-labels-${messageKey}`} labels={labels} align={msg.role === "user" ? "end" : "start"} /> : null;
          // One shape with or without notices, so lines arriving on a reload do not remount the view.
          if (!isVisible || currentRefIdx === undefined) return <Fragment key={`${keyPrefix}-${messageKey}`}>{labelMark}{view}{noticeLines}</Fragment>;
          return (
            <div key={`${keyPrefix}-${messageKey}`} data-entry-id={entryIds[idx]} ref={options.attachRef === false ? undefined : attachVisibleRef(idx, currentRefIdx)}>
              {labelMark}
              {view}
              {noticeLines}
            </div>
          );
        };

        const rendered: ReactNode[] = [];
        for (let idx = displayOffset; idx < messages.length;) {
          const hasAnchor = isAnchor(idx);
          if (!hasAnchor && (idx !== 0 || idx === sideHistory.boundaryIndex)) {
            rendered.push(renderMessage(idx));
            idx += 1;
            continue;
          }

          // The first history page starts at a fixed entry count, so a turn
          // longer than that page begins without its anchor. Group the
          // leading segment anyway instead of flattening the whole turn.
          const userIdx = hasAnchor ? idx : -1;
          const groupStartIdx = hasAnchor ? idx : 0;
          let endIdx = idx + 1;
          while (endIdx < messages.length && !isAnchor(endIdx)) endIdx += 1;

          const finalAssistantIdx = findFinalAssistantIndex(messages, userIdx, endIdx);

          if (finalAssistantIdx === -1) {
            for (let renderIdx = groupStartIdx; renderIdx < endIdx; renderIdx++) {
              rendered.push(renderMessage(renderIdx));
            }
            idx = endIdx;
            continue;
          }

          const isLiveTail = (sessionBusy || isStreaming) && endIdx === messages.length && userIdx === lastAnchorIdx;
          if (isLiveTail) {
            for (let renderIdx = groupStartIdx; renderIdx < endIdx; renderIdx++) {
              rendered.push(renderMessage(renderIdx));
            }
            idx = endIdx;
            continue;
          }

          if (hasAnchor) rendered.push(renderMessage(userIdx));

          // A leading segment without its anchor has no start time, and neither has the bubble a
          // send shows at once: it carries the browser's clock, not pi's, until the reload after
          // the run brings the session file's entry (the only kind with an entry id).
          const turnDurationMs = hasAnchor && entryIds[userIdx] ? getTurnDurationMs(messages, userIdx, endIdx) : undefined;

          const finalViews = getFinalAnswerViews(finalAnswerViewCache, messages[finalAssistantIdx] as AssistantMessage);
          const finalAnswerMessage = finalViews.answer;

          const processViews: ReactNode[] = [];
          // processViews also holds the notice lines of steps that show nothing else.
          let processMessageCount = 0;
          let processToolCount = 0;
          let processRefIdx: number | undefined;
          let revealProcess = false;
          // The steps' labels show above the fold, folded or not; the final message's go above its answer.
          const processLabels: string[] = [];

          for (let processIdx = userIdx + 1; processIdx <= finalAssistantIdx; processIdx++) {
            const processMessage = messages[processIdx];
            if (processMessage.role === "custom") {
              // Not counted either: a turn whose only extra is a hidden message has no process details.
              if (isHiddenCustomMessage(processMessage)) continue;
              revealProcess ||= Boolean(pendingSearchScroll && pendingSearchScroll.entryId === entryIds[processIdx]);
              processMessageCount += 1;
              processLabels.push(...(messageLabels?.[processIdx] ?? []));
              processViews.push(renderMessage(processIdx, { attachRef: false, keyPrefix: "process", withLabels: false }));
              continue;
            }
            if (processMessage.role !== "assistant") {
              processLabels.push(...(messageLabels?.[processIdx] ?? []));
              continue;
            }
            const message = processIdx === finalAssistantIdx ? finalViews.process : processMessage;
            // The final message's notices go under its answer when it has one.
            const withNotices = processIdx !== finalAssistantIdx || !finalAnswerMessage;
            if (withNotices) processLabels.push(...(messageLabels?.[processIdx] ?? []));
            const blocks = getDisplayableAssistantBlocks(message);
            if (blocks.length === 0) {
              const notices = withNotices ? getTranscriptNotices(processMessage) : [];
              if (notices.length > 0) processViews.push(<TranscriptNoticeLines key={`process-notices-${messageKeys[processIdx]}`} notices={notices} />);
              continue;
            }
            processRefIdx ??= visibleRefIndexByMessage.get(processIdx);
            processToolCount += countToolCallBlocks(blocks);
            processMessageCount += 1;
            revealProcess ||= Boolean(pendingSearchScroll && entryIds[processIdx] === pendingSearchScroll.entryId && (!searchBlock || blocks.includes(searchBlock)));
            processViews.push(renderMessage(processIdx, {
              attachRef: false,
              keyPrefix: "process",
              messageOverride: message,
              showTimestamp: false,
              withNotices,
              withLabels: false,
            }));
          }

          const processLabelMark = processLabels.length > 0
            ? <EntryLabelMark key={`process-labels-${messageKeys[groupStartIdx]}`} labels={processLabels} align="start" />
            : null;
          // Only notice lines, from steps that show nothing else: no fold for them.
          if (processMessageCount === 0) {
            if (processLabelMark) rendered.push(processLabelMark);
            rendered.push(...processViews);
          } else if (processViews.length > 0) {
            const answered = collapsesProcessDetails(finalAnswerMessage);
            // The steps inside the fold: the final message's own notices and usage go under its answer.
            const foldedMessages = messages.slice(userIdx + 1, finalAnswerMessage ? finalAssistantIdx : finalAssistantIdx + 1);
            rendered.push(
              <div
                key={`process-group-${messageKeys[groupStartIdx]}`}
                ref={processRefIdx === undefined ? undefined : (el) => { messageRefs.current[processRefIdx] = el; }}
              >
                {processLabelMark}
                {/* Re-key on answer availability: useState reads defaultExpanded only
                    on mount, so a turn first rendered without an answer (expanded)
                    would otherwise stay open once its answer shows up, e.g. when
                    switching between an answered and an unanswered leaf of the same
                    turn. Manual toggles survive every other re-render. */}
                <ProcessDetailsGroup key={answered ? "answered" : "unanswered"} messageCount={processMessageCount} toolCallCount={processToolCount} durationMs={turnDurationMs} cost={sumCost(foldedMessages)} cacheMisses={summarizeCacheMisses(foldedMessages)} defaultExpanded={!answered} reveal={revealProcess} t={t}>
                  {processViews}
                </ProcessDetailsGroup>
              </div>,
            );
          }

          if (finalAnswerMessage) {
            // Each tool call is stored as its own assistant entry, so the
            // final answer alone carries no record of what the turn wrote.
            // Gather the turn's assistant blocks and derive the file list
            // from the write/edit calls among them.
            const turnContent: AssistantContentBlock[] = [];
            for (let i = userIdx + 1; i <= finalAssistantIdx; i++) {
              const m = messages[i];
              if (m?.role === "assistant") {
                for (const b of (m as AssistantMessage).content ?? []) turnContent.push(b);
              }
            }
            const writtenFiles = keepWrittenFiles(finalViews, extractTurnWrittenFiles(turnContent, toolResultsMap, messageCwd));
            rendered.push(renderMessage(finalAssistantIdx, {
              messageOverride: finalAnswerMessage,
              writtenFiles,
              // Without process details the turn's time goes under the answer.
              turnDurationMs: processViews.length === 0 ? turnDurationMs : undefined,
              recoverTruncation: endIdx === messages.length && !isStreaming && !hasAssistantAnswer(finalAnswerMessage),
            }));
          }
          for (let renderIdx = finalAssistantIdx + 1; renderIdx < endIdx; renderIdx++) {
            rendered.push(renderMessage(renderIdx));
          }
          idx = endIdx;
        }
        const { startIndex } = getVisibleRenderWindow(rendered.length, visibleCount);
        const hasMore = startIndex > 0 || (!sideHistory.collapsed && hasEarlierMessages);
        return (
          <>
            {hasMore && (
               <div ref={setSentinel} className="py-3 text-center text-xs text-text-muted">
                 {t("chat.loadEarlier")}
              </div>
            )}
            <div ref={attachTranscriptRows} className="transcript-rows">{rendered.slice(startIndex)}</div>
          </>
        );
      })()}
    </>
  );
}

import { useMemo } from "react";
import type { AssistantMessage, ToolResultMessage } from "@pi-web-desktop/session-content/types";
import { getTurnAnchors, hasTurnRef } from "@pi-web-desktop/session-content/message-display";
import type { FinalAnswerViews } from "@web/chat/messages/turn-views";
import { labelsByMessage } from "@pi-web-desktop/session-content/entry-labels";
import { getUserInputText } from "./turns";
import type { useChatSession } from "../useChatSession";
import type { useTranscriptHistory } from "./useTranscriptHistory";

export function useDisplayedTurns(
  chatSession: ReturnType<typeof useChatSession>,
  historyView: ReturnType<typeof useTranscriptHistory>,
) {
  const { isStreaming } = chatSession;
  const {
    history: { data: sessionData, messages, entryIds },
    runtime: { agentRunning },
    stream: { activeToolResults },
  } = chatSession.agent;
  const { sideHistory } = historyView;

  const displayMessages = useMemo(
    () => (sideHistory.displayOffset > 0 ? messages.slice(sideHistory.displayOffset) : messages),
    [messages, sideHistory.displayOffset],
  );
  // While a run goes, an extension message that opened it anchors its turn before the reply lands.
  const openTail = agentRunning || isStreaming;
  const turnAnchors = useMemo(() => getTurnAnchors(displayMessages, { openTail }), [displayMessages, openTail]);
  // pi's entry labels on the messages they mark (packages/session-content/src/entry-labels.ts): a mark above each in the transcript, and on its turn in the minimap.
  const sessionLabels = sessionData?.labels;
  const messageLabels = useMemo(() => labelsByMessage(messages, entryIds, sessionLabels), [messages, entryIds, sessionLabels]);
  const displayMessageLabels = useMemo(
    () => (messageLabels && sideHistory.displayOffset > 0 ? messageLabels.slice(sideHistory.displayOffset) : messageLabels),
    [messageLabels, sideHistory.displayOffset],
  );
  const turnRefCount = displayMessages.reduce((count, message, idx) => count + (hasTurnRef(message, turnAnchors[idx]) ? 1 : 0), 0);
  // Stable Map identity: `messages` doesn't change during streaming updates
  // (the streaming message lives in streamingStore), so memoized MessageViews
  // skip re-rendering on every message_update event. An inline `new Map()`
  // here used to defeat MessageView's memo() on each streamed chunk.
  const toolResultsMap = useMemo(() => {
    const map = new Map(activeToolResults);
    for (const msg of messages) {
      if (msg.role === "toolResult") {
        map.set((msg as ToolResultMessage).toolCallId, msg as ToolResultMessage);
      }
    }
    return map;
  }, [activeToolResults, messages]);
  // Same idea for the copies a grouped turn passes MessageView (see getFinalAnswerViews).
  const finalAnswerViewCache = useMemo(() => new WeakMap<AssistantMessage, FinalAnswerViews>(), []);
  const inputHistory = useMemo(() => {
    const seen = new Set<string>();
    const history: string[] = [];
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const text = getUserInputText(messages[i]);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      history.push(text);
      if (history.length >= 50) break;
    }
    return history.reverse();
  }, [messages]);

  return {
    turnAnchors, turnRefCount, inputHistory, displayMessages, messageLabels, displayMessageLabels,
    toolResultsMap, finalAnswerViewCache,
  };
}

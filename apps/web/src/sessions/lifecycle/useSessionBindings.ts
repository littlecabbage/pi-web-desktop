import type { SlashCommandInfo } from "../commands/command-types";
import type { AgentWireEvent } from "@pi-web-desktop/session-content/agent-events";
import { useExtensionUi } from "../extensions/useExtensionUi";
import { useState, useCallback, useRef } from "react";
import type { AgentMessage } from "@pi-web-desktop/session-content/types";
import type { DeliveredUserMessage } from "@web/sessions/stream/message-keys";
import type { SessionScope, UnconfirmedSend } from "../session-types";
import type { useRunState } from "./useRunState";

export function useSessionBindings(
  scope: SessionScope,
  run: ReturnType<typeof useRunState>,
) {
  const { session, onAttentionNeeded } = scope;
  const { addNotice } = run;

  const isCompactingRef = useRef(false);
  const extensionUiCountRef = useRef(0);
  const sessionIdRef = useRef<string | null>(session?.id ?? null);
  const {
    openExtensionUiCount, awaitsAnswer, extensionDialog, waitingExtensionDialogCount, waitingCustomUis, longLivedCustomUis,
    extensionStatuses, extensionWidgets, extensionFooter, extensionHeader, webCardWaits, webCardFallbacks, webCardsRevision,
    handleExtensionUiRequest, removeExtensionDialog, extensionUiConnected, dropExtensionUiRequests, applyExtensionDisplays,
    sendExtensionCustomInput, resizeExtensionCustomUi, resizeExtensionFooter, answerWebCard, messageWebCard, fallBackWebCard,
  } = useExtensionUi({ sessionIdRef, addNotice, onAttentionNeeded, chatInputRef: scope.chatInputRef });
  // The id commands go to, as state: a fresh composer's session has one before the page's
  // `session` does (its first prompt may still be out, held by a command's custom UI).
  const [commandSessionId, setCommandSessionId] = useState<string | null>(session?.id ?? null);
  const endedSessionRef = useRef<string | null>(null);
  const sessionPropIdRef = useRef<string | null>(session?.id ?? null);
  // False while the session carries no tool selection of its own, so its loadout
  // follows settings.json defaultTools and the picker must say so rather than
  // labelling it with whichever preset the resolved tools happen to match.
  const sessionToolsPinnedRef = useRef(false);
  const agentRunningRef = useRef(false);
  const sdkAgentActiveRef = useRef(false);
  const rpcPromptPendingRef = useRef(false);
  const notifiedPromptRunIdRef = useRef(-1);
  const bashRunningRef = useRef(false);
  /** The session read under way when a `!` result was held for the run's end (`PendingBash`). */
  const deferredBashReadSeqRef = useRef(0);
  const bashRecoveryIdRef = useRef(0);
  const handleAgentEventRef = useRef<((event: AgentWireEvent) => void) | null>(null);
  const executeBashRef = useRef<(command: string, excludeFromContext: boolean) => Promise<void> | undefined>(undefined);
  const handleNavigateRef = useRef<((entryId: string) => Promise<boolean>) | undefined>(undefined);
  const ensuringNewSessionRef = useRef<Promise<string | null> | null>(null);
  // The command list as last loaded, and the get_commands request under way, if
  // any. A bare /mcp reads them to tell whose /mcp it is (handleBuiltinSlashCommand).
  // The generation moves on with every request and every clear, and only a request
  // still current writes its answer: one that set_tools outdated (or a newer request)
  // would otherwise put back the list of a session that is no longer there.
  const slashCommandsRef = useRef<SlashCommandInfo[]>([]);
  const slashCommandsLoadRef = useRef<Promise<SlashCommandInfo[] | null> | null>(null);
  const slashCommandsGenerationRef = useRef(0);
  const newSessionPromotedRef = useRef(false);
  const promptRunIdRef = useRef(0);
  const optimisticUserMessageKeyRef = useRef<string | null>(null);
  // The optimistic bubble itself, set with its key.
  const optimisticUserMessageRef = useRef<AgentMessage | null>(null);
  // The last user message_end shown, until the wrapper's user_message_entry names its entry.
  const deliveredUserMessageRef = useRef<DeliveredUserMessage | null>(null);
  // The run whose prompt the server is known to have got: one of its events
  // (agent_start, prompt_done, queue_update, its user message) arrived, maybe
  // before its request failed. Later ones clear the unconfirmed record itself.
  const landedPromptRunIdRef = useRef<number | null>(null);
  const unconfirmedSendRef = useRef<UnconfirmedSend | null>(null);
  // The context the newest session read found, and the order its request
  // started in: only a read started after the run settled can settle it.
  const sessionReadSeqRef = useRef(0);
  // Reads started up to this one predate a run's end (invalidateSessionReads()).
  const readsBeforeRunEndRef = useRef(0);
  const lastReadContextRef = useRef<{ sid: string; seq: number; messages: AgentMessage[]; entryIds: string[] } | null>(null);
  const markPromptLanded = useCallback(() => {
    landedPromptRunIdRef.current = promptRunIdRef.current;
    if (unconfirmedSendRef.current?.runId === promptRunIdRef.current) unconfirmedSendRef.current = null;
  }, []);

  return {
    isCompactingRef, extensionUiCountRef, sessionIdRef, openExtensionUiCount, sessionPropIdRef,
    agentRunningRef, bashRunningRef, ensuringNewSessionRef, endedSessionRef, sdkAgentActiveRef,
    rpcPromptPendingRef, handleAgentEventRef, newSessionPromotedRef, promptRunIdRef, sessionReadSeqRef,
    readsBeforeRunEndRef, applyExtensionDisplays, sessionToolsPinnedRef, deferredBashReadSeqRef,
    lastReadContextRef, setCommandSessionId, removeExtensionDialog, slashCommandsRef, slashCommandsLoadRef,
    slashCommandsGenerationRef, notifiedPromptRunIdRef, bashRecoveryIdRef, optimisticUserMessageKeyRef,
    unconfirmedSendRef, handleExtensionUiRequest, extensionUiConnected, optimisticUserMessageRef,
    deliveredUserMessageRef, markPromptLanded, executeBashRef, handleNavigateRef, landedPromptRunIdRef,
    dropExtensionUiRequests, awaitsAnswer, extensionDialog, waitingExtensionDialogCount, waitingCustomUis,
    longLivedCustomUis, extensionStatuses, extensionWidgets, extensionFooter, extensionHeader, webCardWaits,
    webCardFallbacks, webCardsRevision, sendExtensionCustomInput, resizeExtensionCustomUi,
    resizeExtensionFooter, answerWebCard, messageWebCard, fallBackWebCard, commandSessionId,
  };
}

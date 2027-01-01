import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import { useCallback } from "react";
import type { SessionInfo } from "@pi-web-desktop/session-content/types";
import { sendAgentCommand } from "@web/client/agent-client";
import { createSideChat, SIDE_REFUSAL_MESSAGES } from "@web/client/side-chat-client";
import { forkFailureMessage } from "@web/sessions/commands/fork-error";
import { rekeyDraft, setDraft, type ChatDraft } from "@web/storage/draft-store";
import type { SessionScope, CompactCommandResult } from "../session-types";
import { readCompactResult } from "../commands/compact-result";
import type { useHistoryState } from "./useHistoryState";
import type { useRunState } from "../lifecycle/useRunState";
import type { useSessionBindings } from "../lifecycle/useSessionBindings";
import type { useModelBindings } from "../lifecycle/useModelBindings";
import type { useSessionHistory } from "./useSessionHistory";
import type { useNewSession } from "../lifecycle/useNewSession";
import type { useSendRecovery } from "../recovery/useSendRecovery";

export function useHistoryNavigation({ scope, records, run, bindings, selection, reads, creation, recovery }: {
  scope: SessionScope;
  records: ReturnType<typeof useHistoryState>;
  run: ReturnType<typeof useRunState>;
  bindings: ReturnType<typeof useSessionBindings>;
  selection: ReturnType<typeof useModelBindings>;
  reads: ReturnType<typeof useSessionHistory>;
  creation: ReturnType<typeof useNewSession>;
  recovery: ReturnType<typeof useSendRecovery>;
}) {
  const { session, onSessionForked, onSideSession, isNew } = scope;
  const { activeLeafId, setActiveLeafId } = records;
  const { setForkingEntryId, isCompacting, setIsCompacting, setCompactError, setCompactResult, addNotice } = run;
  const { sessionIdRef, agentRunningRef, bashRunningRef, handleNavigateRef } = bindings;
  const { missingCwd } = selection;
  const { loadSession, loadContext } = reads;
  const { promoteNewSession } = creation;
  const { translate } = recovery;

  /** `draft` is what the new session's composer starts with: the forked message, as pi's /fork leaves it in the editor. */
  const handleFork = useCallback(async (entryId: string, draft?: ChatDraft) => {
    if (bashRunningRef.current) return;
    const sid = sessionIdRef.current;
    if (!sid) return;
    setForkingEntryId(entryId);
    try {
      const result = await sendAgentCommand<{ cancelled?: boolean; newSessionId?: string }>(sid, {
        type: "fork",
        entryId,
      });
      const { cancelled, newSessionId } = result ?? {};
      if (!cancelled && newSessionId) {
        if (draft) setDraft(newSessionId, draft);
        onSessionForked?.(newSessionId);
      }
    } catch (e) {
      console.error("Fork failed:", e);
      addNotice({ type: "error", message: e instanceof Error ? e.message : String(e) });
    } finally {
      setForkingEntryId(null);
    }
  }, [addNotice, onSessionForked, bashRunningRef, sessionIdRef, setForkingEntryId]);

  /**
   * pi's Fork for a session whose folder is gone (pi 1.5.2): the whole session
   * copied into `cwd`, a folder that exists (POST /api/sessions/[id]/fork
   * `{ cwd }`), then opened. The draft goes along, as the refused prompt was
   * given back to it. Resolves to an error to show, or null.
   */
  const forkIntoCwd = useCallback(async (cwd: string): Promise<string | null> => {
    const sid = sessionIdRef.current;
    if (!sid) return translate("sidebar.forkNotFound");
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sid)}/fork`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cwd }),
      });
      const data = await res.json().catch(() => ({})) as { sessionId?: string; session?: SessionInfo; code?: string; error?: string };
      if (!res.ok || !data.sessionId || !data.session) {
        const { key, params } = forkFailureMessage(data.code, data.error ?? `HTTP ${res.status}`);
        return translate(key, params);
      }
      const input = scope.chatInputRef?.current;
      if (input) input.rekeyDraft(sid, data.sessionId);
      else rekeyDraft(sid, data.sessionId);
      onSessionForked?.(data.sessionId, data.session);
      return null;
    } catch (e) {
      return translate("sidebar.forkFailed", { error: e instanceof Error ? e.message : String(e) });
    }
  }, [onSessionForked, scope.chatInputRef, translate, sessionIdRef]);
  const canForkMissingCwd = Boolean(missingCwd) && !isNew && Boolean(session?.id)
    && session?.relation?.kind !== "subagent" && session?.relation?.kind !== "side";

  const handleNavigate = useCallback(async (entryId: string): Promise<boolean> => {
    if (bashRunningRef.current) return false;
    const sid = sessionIdRef.current;
    if (!sid) return false;
    try {
      const result = await sendAgentCommand<{ cancelled?: boolean }>(sid, {
        type: "navigate_tree",
        targetId: entryId,
      });
      if (result?.cancelled || sessionIdRef.current !== sid) return false;
      await loadSession(sid);
      return sessionIdRef.current === sid;
    } catch (e) {
      console.error("Failed to navigate:", e);
      return false;
    }
  }, [loadSession, bashRunningRef, sessionIdRef]);
  handleNavigateRef.current = handleNavigate;

  const handleLeafChange = useCallback(async (leafId: string | null) => {
    // pi refuses navigate_tree mid-run: it moves the one leaf the running agent
    // appends to. Switching only the view would render the live run under
    // another branch, so the switch waits for the run like the server does.
    if (bashRunningRef.current || agentRunningRef.current || isCompacting) return;
    // The branch shown already: nothing to switch. Since pi 1.8, navigating to the
    // leaf itself when it is a user or custom message moves the leaf to its parent,
    // as "Edit from here" means, which would drop that message from the context.
    if (leafId === activeLeafId) return;
    setActiveLeafId(leafId);
    const sid = sessionIdRef.current;
    if (!sid) return;
    await loadContext(sid, leafId);
    if (leafId) {
      sendAgentCommand(sid, { type: "navigate_tree", targetId: leafId }).catch(() => {});
    }
  }, [activeLeafId, isCompacting, loadContext, agentRunningRef, bashRunningRef, sessionIdRef, setActiveLeafId]);

  /**
   * Manual compaction (the Compact button and `/compact`). Never awaited by a
   * caller that holds the composer: the compact POST is blocking and lasts the
   * whole compaction, and `runBuiltinCommand` keeps the composer's fieldset
   * disabled until the command resolves. The compaction reports itself — the
   * Compacting status, Stop compaction, the result banner and its error.
   */
  /** Resolves false when the compaction failed. */
  const handleCompact = useCallback(async (customInstructions?: string): Promise<boolean> => {
    const sid = sessionIdRef.current;
    if (!sid || isCompacting) return true;
    setIsCompacting(true);
    setCompactError(null);
    setCompactResult(null);
    try {
      const result = await sendAgentCommand<CompactCommandResult>(sid, {
        type: "compact",
        ...(customInstructions ? { customInstructions } : {}),
      });
      setCompactResult(readCompactResult(result, "manual"));
      // Keep the composer mounted: a loading screen would discard its focus
      // and selection while the user is writing the next prompt.
      if ((await loadSession(sid)).status === "loaded") promoteNewSession();
      return true;
    } catch (e) {
      setCompactError(e instanceof Error ? e.message : String(e));
      setCompactResult(null);
      return false;
    } finally {
      setIsCompacting(false);
    }
  }, [isCompacting, loadSession, promoteNewSession, sessionIdRef, setCompactError, setCompactResult, setIsCompacting]);

  // The banner otherwise stays until the next compaction, e.g. "Nothing to compact".
  const dismissCompactError = useCallback(() => setCompactError(null), [setCompactError]);

  /**
   * Fork this session into a side chat and open its tab: `/side` and the selected-text
   * popover. `prompt` is its first message, `name` what to call it instead of that
   * message's first line. Answers the refusal to show, or null.
   */
  const startSideChat = useCallback(async (prompt: string | null, name?: string): Promise<string | null> => {
    // The route refuses these too; a tab has nowhere to open another tab from.
    const relationKind = scope.session?.relation?.kind;
    if (relationKind === "side" || relationKind === "subagent") return translate(SIDE_REFUSAL_MESSAGES[relationKind]);
    // Unlike the other built-ins, no ensureNewSession(): forking a session
    // that does not exist yet has nothing to inherit.
    const sourceId = sessionIdRef.current;
    if (!sourceId) return translate("sideChat.error.noSession");
    const result = await createSideChat(sourceId, translate, name);
    if ("error" in result) return result.error;
    onSideSession?.(result.session, prompt);
    return null;
  }, [onSideSession, scope.session?.relation?.kind, translate, sessionIdRef]);

  return {
    handleCompact, startSideChat, handleLeafChange, handleFork, forkIntoCwd, canForkMissingCwd, handleNavigate,
    dismissCompactError,
  };
}

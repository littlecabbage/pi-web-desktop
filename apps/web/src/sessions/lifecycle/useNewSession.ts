import type { SessionScope } from "../session-types";
import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import type { SelectedModel, ThinkingLevelOption } from "../useSessionModels";
import { useCallback } from "react";
import { AgentCommandError } from "@web/client/agent-client";
import { missingCwdFromBody } from "@pi-web-desktop/contracts/missing-cwd";
import { rekeyDraft } from "@web/storage/draft-store";
import { getToolNamesForPreset } from "@pi-web-desktop/contracts/tool-presets";
import type { useRunState } from "./useRunState";
import type { useSessionBindings } from "./useSessionBindings";
import type { useModelBindings } from "./useModelBindings";

export function useNewSession({ scope, run, bindings, selection }: {
  scope: SessionScope;
  run: ReturnType<typeof useRunState>;
  bindings: ReturnType<typeof useSessionBindings>;
  selection: ReturnType<typeof useModelBindings>;
}) {
  const { newSessionCwd, newSessionDraftKey, onSessionCreated, isNew } = scope;
  const { toolPreset } = run;
  const {
    sessionIdRef, setCommandSessionId, sessionToolsPinnedRef, ensuringNewSessionRef, newSessionPromotedRef,
  } = bindings;
  const {
    draftKeyAliasesRef, newSessionModelOverrideRef, thinkingLevelOverrideRef, setPendingModel,
    applyNewSessionStartState,
  } = selection;

  const promoteNewSession = useCallback((messageCount = 0, firstMessage = "(no messages)") => {
    const sid = sessionIdRef.current;
    if (!isNew || !newSessionCwd || !sid || newSessionPromotedRef.current) return;
    newSessionPromotedRef.current = true;
    const provisionalDraftKey = newSessionDraftKey;
    if (!provisionalDraftKey) return;
    if (provisionalDraftKey !== sid) {
      draftKeyAliasesRef.current.set(provisionalDraftKey, sid);
      const input = scope.chatInputRef?.current;
      if (input) input.rekeyDraft(provisionalDraftKey, sid);
      else rekeyDraft(provisionalDraftKey, sid);
    }
    onSessionCreated?.({
      id: sid,
      path: "",
      cwd: newSessionCwd,
      name: undefined,
      created: new Date().toISOString(),
      modified: new Date().toISOString(),
      messageCount,
      firstMessage,
      transient: true,
    }, provisionalDraftKey);
  }, [isNew, newSessionCwd, newSessionDraftKey, onSessionCreated, scope.chatInputRef, draftKeyAliasesRef, newSessionPromotedRef, sessionIdRef]);

  const ensureNewSession = useCallback(async () => {
    if (sessionIdRef.current) return sessionIdRef.current;
    if (!isNew || !newSessionCwd) return sessionIdRef.current;
    if (ensuringNewSessionRef.current) return ensuringNewSessionRef.current;

    const promise = (async () => {
      // Only send explicit user overrides. The server resolves the current
      // enabledModels scope atomically with AgentSession construction.
      const selectedModel = newSessionModelOverrideRef.current;
      const selectedThinkingLevel = thinkingLevelOverrideRef.current;
      if (selectedModel) setPendingModel(selectedModel);
      // Undefined means the user never overrode the loadout: omit the field entirely
      // so pi resolves settings.json defaultTools instead of being pinned to ours (#700).
      const toolNames = getToolNamesForPreset(toolPreset);
      sessionToolsPinnedRef.current = toolNames !== undefined;
      const res = await fetch("/api/agent/new", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cwd: newSessionCwd,
          type: "ensure_session",
          ...(toolNames !== undefined ? { toolNames } : {}),
          ...(selectedModel ? { provider: selectedModel.provider, modelId: selectedModel.modelId } : {}),
          ...(selectedThinkingLevel
            ? { thinkingLevel: selectedThinkingLevel }
            : {}),
        }),
      });
      if (!res.ok) {
        // The server's reason (a project folder that no longer exists, a model Chat only
        // cannot load) beats a bare status.
        const body = await res.json().catch(() => null) as { error?: unknown } | null;
        const message = typeof body?.error === "string" ? body.error : `HTTP ${res.status}`;
        const cwdGone = missingCwdFromBody(body);
        throw cwdGone ? new AgentCommandError(message, res.status, undefined, undefined, cwdGone) : new Error(message);
      }
      const result = await res.json() as {
        sessionId: string;
        model?: SelectedModel | null;
        thinkingLevel?: ThinkingLevelOption;
      };
      const realId = result.sessionId;
      sessionIdRef.current = realId;
      setCommandSessionId(realId);
      applyNewSessionStartState(result, selectedModel, selectedThinkingLevel);
      return realId;
    })();

    ensuringNewSessionRef.current = promise;
    try {
      return await promise;
    } finally {
      ensuringNewSessionRef.current = null;
    }
  }, [applyNewSessionStartState, isNew, newSessionCwd, toolPreset, newSessionModelOverrideRef, setPendingModel, thinkingLevelOverrideRef, ensuringNewSessionRef, sessionIdRef, sessionToolsPinnedRef, setCommandSessionId]);

  return { ensureNewSession, promoteNewSession };
}

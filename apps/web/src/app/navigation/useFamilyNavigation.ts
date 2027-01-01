import { useCallback, useEffect } from "react";
import { clearDraft, rekeyDraft } from "@web/storage/draft-store";
import type { SessionInfo } from "@pi-web-desktop/session-content/types";
import { deleteFamilyMember } from "@web/client/side-chat-client";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useNavigationState } from "./useNavigationState";
import type { useToolbarFeed } from "../toolbar/useToolbarFeed";
import type { useSideChatTabs } from "@web/workspace/tabs/useSideChatTabs";
import type { useSessionNavigation } from "./useSessionNavigation";
import type { useSessionChanges } from "./useSessionChanges";
import type { useTabClose } from "../panels/useTabClose";

export function useFamilyNavigation({ selection, navigation, toolbar, sideState, navigationActions, sessionChanges, tabs }: {
  selection: ReturnType<typeof useSessionSelection>;
  navigation: ReturnType<typeof useNavigationState>;
  toolbar: ReturnType<typeof useToolbarFeed>;
  sideState: ReturnType<typeof useSideChatTabs>;
  navigationActions: ReturnType<typeof useSessionNavigation>;
  sessionChanges: ReturnType<typeof useSessionChanges>;
  tabs: ReturnType<typeof useTabClose>;
}) {
  const { selectedSession, selectedSessionRef } = selection;
  const { activeNewSessionDraftKeyRef, setRefreshKey } = navigation;
  const { chatInputRef } = toolbar;
  const { agentTabs } = sideState;
  const { handleSelectSession } = navigationActions;
  const { handleSessionDeleted } = sessionChanges;
  const { handleCloseFileTab } = tabs;

  // An extension's ctx.shutdown() ended the session's runtime, as pi quits: leave it the
  // way a deleted session is left (the refreshed list shows whether its file remains).
  const handleSessionEnded = useCallback((sessionId: string) => {
    const shown = selectedSessionRef.current?.id === sessionId;
    handleSessionDeleted(sessionId);
    // Ended or deleted elsewhere: what was typed there goes to the fresh composer in its place.
    const draftKey = activeNewSessionDraftKeyRef.current;
    if (shown && draftKey) {
      const input = chatInputRef.current;
      if (input) input.rekeyDraft(sessionId, draftKey);
      else rekeyDraft(sessionId, draftKey);
    }
    handleCloseFileTab(`agent:${sessionId}`);
  }, [handleSessionDeleted, handleCloseFileTab, activeNewSessionDraftKeyRef, chatInputRef, selectedSessionRef]);

  // The Agents switcher's Delete on a side chat or a settled subagent: its tab
  // goes with it, and the main chat showing it goes back to the parent, as the
  // Main agent row does (`handleSessionDeleted` would leave the family for a
  // fresh composer).
  const handleDeleteFamilyMember = useCallback(async (sessionId: string, root: SessionInfo): Promise<string | null> => {
    const result = await deleteFamilyMember(sessionId);
    if (result) return result.error;
    clearDraft(sessionId);
    handleCloseFileTab(`agent:${sessionId}`);
    if (selectedSessionRef.current?.id === sessionId) {
      handleSelectSession(root);
      setRefreshKey((key) => key + 1);
    } else {
      handleSessionDeleted(sessionId);
    }
    return null;
  }, [handleCloseFileTab, handleSelectSession, handleSessionDeleted, selectedSessionRef, setRefreshKey]);

  // One session, one chat: opening a subagent or side chat in the main chat closes its tab.
  const selectedSessionId = selectedSession?.id;
  useEffect(() => {
    if (agentTabs.some((tab) => tab.sessionId === selectedSessionId)) handleCloseFileTab(`agent:${selectedSessionId}`);
  }, [agentTabs, handleCloseFileTab, selectedSessionId]);

  const handleViewFullHistory = useCallback(() => {
    if (!selectedSession) return;
    window.open(
      `/api/sessions/${encodeURIComponent(selectedSession.id)}/export?inline=1`,
      "_blank",
      "noopener,noreferrer",
    );
  }, [selectedSession]);

  return { handleViewFullHistory, handleSessionEnded, handleDeleteFamilyMember };
}

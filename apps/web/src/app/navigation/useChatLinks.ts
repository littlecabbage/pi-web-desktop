import { useCallback } from "react";
import { buildAtMentionText, buildAtMentionsText, buildFileLineMentionText } from "@pi-web-desktop/component-sdk/file-fuzzy";
import type { SessionInfo } from "@pi-web-desktop/session-content/types";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useNavigationState } from "./useNavigationState";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useToolbarFeed } from "../toolbar/useToolbarFeed";

export function useChatLinks({ initialization, navigation, layout, toolbar }: {
  initialization: ReturnType<typeof useAppInitialization>;
  navigation: ReturnType<typeof useNavigationState>;
  layout: ReturnType<typeof usePanelLayout>;
  toolbar: ReturnType<typeof useToolbarFeed>;
}) {
  const { isMobile } = initialization;
  const { sidebarControlRef } = navigation;
  const { setSidebarOpen, setRightPanelOpen } = layout;
  const { chatInputRef } = toolbar;

  // Same path format as the chat input's @ autocomplete.
  const handleAtMention = useCallback((relativePath: string, isDir: boolean) => {
    chatInputRef.current?.insertText(buildAtMentionText(relativePath, isDir));
    if (isMobile) { setRightPanelOpen(false); setSidebarOpen(false); }
  }, [isMobile, chatInputRef, setRightPanelOpen, setSidebarOpen]);

  // The row menu's "Insert into chat": the session becomes a chip in the open
  // composer and its token is written when that message is sent (#1716).
  const handleInsertSessionReference = useCallback((session: SessionInfo) => {
    chatInputRef.current?.addSessionReference({
      id: session.id,
      title: session.name || session.firstMessage || session.id,
      cwd: session.cwd,
      modified: session.modified,
    });
    if (isMobile) setSidebarOpen(false);
  }, [isMobile, chatInputRef, setSidebarOpen]);

  // A quoted session's title in the transcript opens it here, as its sidebar
  // row does: the sidebar holds the list and the pick rules (side chats).
  const openSessionInPage = useCallback(
    (sessionId: string) => sidebarControlRef.current?.openSession(sessionId) ?? false,
    [sidebarControlRef],
  );

  const handleAtMentions = useCallback((entries: Array<{ path: string; isDir: boolean }>) => {
    const mentions = buildAtMentionsText(entries);
    if (mentions) chatInputRef.current?.insertText(mentions);
    if (isMobile) { setRightPanelOpen(false); setSidebarOpen(false); }
  }, [isMobile, chatInputRef, setRightPanelOpen, setSidebarOpen]);

  const handleFileLineMention = useCallback((relativePath: string, startLine: number, endLine: number) => {
    chatInputRef.current?.insertText(buildFileLineMentionText(relativePath, startLine, endLine));
    if (isMobile) { setRightPanelOpen(false); setSidebarOpen(false); }
  }, [isMobile, chatInputRef, setRightPanelOpen, setSidebarOpen]);

  return {
    handleAtMention, handleInsertSessionReference, handleAtMentions, handleFileLineMention, openSessionInPage,
  };
}

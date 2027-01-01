import { useEffect, useMemo, type RefObject } from "react";
import { flushSync } from "react-dom";
import { QuoteSelectionPopover } from "@web/chat/composer/QuoteSelectionPopover";
import { isHiddenRelation } from "@pi-web-desktop/contracts/session-family";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useNotificationSettings } from "../notifications/useNotificationSettings";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useNavigationState } from "../navigation/useNavigationState";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useToolbarFeed } from "../toolbar/useToolbarFeed";
import type { useSideChatTabs } from "@web/workspace/tabs/useSideChatTabs";
import type { useSideChatActions } from "./useSideChatActions";

export function useFileQuote({ initialization, preferences, selection, navigation, layout, toolbar, sideState, sideActions }: {
  initialization: ReturnType<typeof useAppInitialization>;
  preferences: ReturnType<typeof useNotificationSettings>;
  selection: ReturnType<typeof useSessionSelection>;
  navigation: ReturnType<typeof useNavigationState>;
  layout: ReturnType<typeof usePanelLayout>;
  toolbar: ReturnType<typeof useToolbarFeed>;
  sideState: ReturnType<typeof useSideChatTabs>;
  sideActions: ReturnType<typeof useSideChatActions>;
}) {
  const { isMobile } = initialization;
  const { quoteSelectionEnabled } = preferences;
  const { selectedSession, runningSessionIds } = selection;
  const { setRefreshKey } = navigation;
  const { setSidebarOpen, setRightPanelOpen, setRightPanelExpanded } = layout;
  const { chatInputRef } = toolbar;
  const { agentTabs } = sideState;
  const { handleNewSideChat } = sideActions;

  // Text selected in a file's Markdown preview goes to the chat on screen, not to the session
  // whose link opened the file: its composer takes the quote, and a side chat forks from it.
  const quoteSourceSessionId = isHiddenRelation(selectedSession?.relation) ? undefined : selectedSession?.id;
  const fileQuoteActions = useMemo(() => quoteSelectionEnabled ? {
    chatInputRef,
    revealComposer: () => {
      // Now, not after this event: the composer takes no focus while the panel covers it.
      flushSync(() => {
        setRightPanelExpanded(false);
        if (isMobile) { setRightPanelOpen(false); setSidebarOpen(false); }
      });
    },
    startSideChat: quoteSourceSessionId
      ? (prompt: string, quote: string) => handleNewSideChat(quoteSourceSessionId, prompt, quote)
      : undefined,
  } : undefined, [handleNewSideChat, isMobile, quoteSelectionEnabled, quoteSourceSessionId, chatInputRef, setRightPanelExpanded, setRightPanelOpen, setSidebarOpen]);

  const renderFileQuote = useMemo(() => fileQuoteActions
    ? (rootRef: RefObject<HTMLElement | null>, filePath: string) =>
        <QuoteSelectionPopover {...fileQuoteActions} rootRef={rootRef} filePath={filePath} />
    : undefined, [fileQuoteActions]);

  // A side chat's first prompt names it: read the name when a run in an open tab starts or ends.
  const runningSideTabs = agentTabs.filter((tab) => tab.side && runningSessionIds.has(tab.sessionId)).map((tab) => tab.sessionId).join();
  useEffect(() => {
    if (runningSideTabs) setRefreshKey((key) => key + 1);
  }, [runningSideTabs, setRefreshKey]);

  return { renderFileQuote };
}

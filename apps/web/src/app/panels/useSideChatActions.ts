import { useCallback, useMemo } from "react";
import { appendSideTab, sideTabsKey } from "@web/workspace/tabs/side-tab-state";
import type { SessionInfo } from "@pi-web-desktop/session-content/types";
import { createSideChat } from "@web/client/side-chat-client";
import { sideChatHit } from "@web/workspace/sidebar/session-search-hit";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useNavigationState } from "../navigation/useNavigationState";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useToolbarFeed } from "../toolbar/useToolbarFeed";
import type { useTopPanels } from "./useTopPanels";
import type { useFileTabs } from "@web/workspace/tabs/useFileTabs";
import type { useSideChatTabs } from "@web/workspace/tabs/useSideChatTabs";
import type { useSessionNavigation } from "../navigation/useSessionNavigation";

export function useSideChatActions({
  initialization, selection, navigation, layout, toolbar, panels, fileState, sideState, navigationActions,
}: {
  initialization: ReturnType<typeof useAppInitialization>;
  selection: ReturnType<typeof useSessionSelection>;
  navigation: ReturnType<typeof useNavigationState>;
  layout: ReturnType<typeof usePanelLayout>;
  toolbar: ReturnType<typeof useToolbarFeed>;
  panels: ReturnType<typeof useTopPanels>;
  fileState: ReturnType<typeof useFileTabs>;
  sideState: ReturnType<typeof useSideChatTabs>;
  navigationActions: ReturnType<typeof useSessionNavigation>;
}) {
  const { translate, isMobile } = initialization;
  const { sessionCatalog, setSessionCatalog } = selection;
  const { setRefreshKey } = navigation;
  const { setSidebarOpen, rightPanelOpen, setRightPanelOpen } = layout;
  const { setSideChatPrompts } = toolbar;
  const { setActiveTopPanel } = panels;
  const { setActiveFileTabId } = fileState;
  const { agentTabs, setAgentTabs, sideTabOwnerRef } = sideState;
  const { handleSelectSession } = navigationActions;

  // Subagent work opens in a right-panel tab instead of hijacking the main chat.
  const handleOpenSubagentTab = useCallback((sessionId: string, label: string, side?: boolean) => {
    setAgentTabs((prev) => prev.some((tab) => tab.sessionId === sessionId)
      ? prev
      : [...prev, { sessionId, label, ...(side ? { side: true } : {}) }]);
    setActiveFileTabId(`agent:${sessionId}`);
    setRightPanelOpen(true);
    if (isMobile) setSidebarOpen(false);
  }, [isMobile, setActiveFileTabId, setAgentTabs, setRightPanelOpen, setSidebarOpen]);

  // The agent switcher's side-panel button: opens a subagent's tab, or closes
  // it when the open panel already has it (the panel closes with its last tab).
  // The switcher stays open beside the panel, except on phones, where the
  // panel covers the chat.
  const openSubagentTabIds = useMemo(
    () => new Set(rightPanelOpen ? agentTabs.map((tab) => tab.sessionId) : []),
    [agentTabs, rightPanelOpen],
  );

  // A side chat's tab belongs to its parent's panel: opened here while the main
  // chat shows that family, else saved with the parent, where the restore effect
  // above finds it as the parent arrives. False when it waits there.
  const openSideChatTab = useCallback((session: SessionInfo, label: string) => {
    const parentId = session.relation?.kind === "side" ? session.relation.parentSessionId : null;
    if (!parentId || parentId === sideTabOwnerRef.current) {
      handleOpenSubagentTab(session.id, label, true);
      return true;
    }
    try {
      const key = sideTabsKey(parentId);
      window.sessionStorage.setItem(key, appendSideTab(window.sessionStorage.getItem(key), session.id, label));
    } catch { /* storage is optional */ }
    return false;
  }, [handleOpenSubagentTab, sideTabOwnerRef]);

  // A search hit in a side chat never picks it as the main chat (ADR 0007): its
  // parent opens with the side chat's tab, as the Agents switcher's tab button
  // shows it.
  const handleSelectSideChat = useCallback((session: SessionInfo) => {
    const target = sideChatHit(session, sessionCatalog, translate("agentSwitcher.sideChat"));
    const parent = target ? sessionCatalog.find((item) => item.id === target.parentSessionId) : undefined;
    // The search can read a list newer than this page's, which the running poll
    // brings up to date: until then a parent it lacks cannot be opened.
    if (!target || !parent) return;
    // The side chat is listed at once: a tab restore keeps only listed sessions.
    setSessionCatalog((prev) => (prev.some((item) => item.id === session.id) ? prev : [session, ...prev]));
    if (!openSideChatTab(session, target.label)) handleSelectSession(parent);
  }, [handleSelectSession, openSideChatTab, sessionCatalog, translate, setSessionCatalog]);

  // `/side` landed (hooks/useAgentSession): open the forked chat's tab, seed
  // its composer when the command carried a prompt, and refresh the list so
  // the family's badge folds the new member in. A fork that landed after the
  // main chat moved on leaves its tab with its own session.
  const handleSideSession = useCallback((session: SessionInfo, prompt: string | null) => {
    if (prompt) setSideChatPrompts((prev) => ({ ...prev, [session.id]: prompt }));
    setSessionCatalog((prev) => [session, ...prev.filter((item) => item.id !== session.id)]);
    openSideChatTab(session, translate("agentSwitcher.sideChat"));
    setRefreshKey((key) => key + 1);
  }, [openSideChatTab, translate, setRefreshKey, setSessionCatalog, setSideChatPrompts]);

  // The switcher's New side chat, on the main agent's row, whichever family member the main chat
  // shows, and with a prompt and a name the file preview's Ask in side chat.
  const handleNewSideChat = useCallback(async (sourceSessionId: string, prompt: string | null = null, name?: string) => {
    const result = await createSideChat(sourceSessionId, translate, name);
    if ("error" in result) return result.error;
    if (isMobile) setActiveTopPanel(null);
    handleSideSession(result.session, prompt);
    return null;
  }, [handleSideSession, isMobile, translate, setActiveTopPanel]);

  return {
    handleNewSideChat, handleOpenSubagentTab, openSubagentTabIds, handleSelectSideChat, handleSideSession,
  };
}

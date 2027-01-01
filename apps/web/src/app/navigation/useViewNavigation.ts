import { useCallback, useRef, useLayoutEffect } from "react";
import { useWorkspaceActions } from "./use-workspace-view";
import { noteSessionNavigation } from "@web/client/session-view-prefetch";
import { clearTabOpenSession, setTabOpenNewSession } from "@web/storage/tab-session";
import { newSessionDraftKeyFor, parkedNewSessionDraftKey, rekeyDraft } from "@web/storage/draft-store";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useNavigationState } from "./useNavigationState";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useTopPanels } from "../panels/useTopPanels";
import type { useWorkspaceTabs } from "@web/workspace/tabs/useWorkspaceTabs";
import type { useSideTabRestore } from "./useSideTabRestore";
import type { useWorkspaceRestore } from "../bootstrap/useWorkspaceRestore";
import type { useSessionNavigation } from "./useSessionNavigation";
import type { useSideChatActions } from "../panels/useSideChatActions";

export function useViewNavigation({
  initialization, selection, navigation, layout, panels, workspaceState, sideRestore, restoration,
  navigationActions, sideActions,
}: {
  initialization: ReturnType<typeof useAppInitialization>;
  selection: ReturnType<typeof useSessionSelection>;
  navigation: ReturnType<typeof useNavigationState>;
  layout: ReturnType<typeof usePanelLayout>;
  panels: ReturnType<typeof useTopPanels>;
  workspaceState: ReturnType<typeof useWorkspaceTabs>;
  sideRestore: ReturnType<typeof useSideTabRestore>;
  restoration: ReturnType<typeof useWorkspaceRestore>;
  navigationActions: ReturnType<typeof useSessionNavigation>;
  sideActions: ReturnType<typeof useSideChatActions>;
}) {
  const { router, overlay, closeView, isMobile } = initialization;
  const { selectedSession, setSelectedSession } = selection;
  const {
    newSessionCwd, setNewSessionCwd, setNewSessionDraftId, activeNewSessionDraftKeyRef, setSessionKey,
  } = navigation;
  const {
    setSidebarOpen, setViewSidebarOpen, setRightPanelOpen, setWorkspaceFileId, sessionSplit, setSplitFocus,
    setMobileToolbarMoreOpen,
  } = layout;
  const { setActiveTopPanel } = panels;
  const { activeCwd, setActiveCwd } = workspaceState;
  const { setInitialSessionRestored } = sideRestore;
  const { skipWorkspaceRestoreRef, invalidateWorkspaceRestore } = restoration;
  const { handleSelectSession, handleNewSession } = navigationActions;
  const { handleSelectSideChat } = sideActions;

  const revealChat = useCallback(() => {
    closeView();
    // In split mode the file stays pinned on the right while switching sessions;
    // in single-pane mode return to the transcript and keep tabs in the strip.
    setSplitFocus("chat");
    if (!sessionSplit) setWorkspaceFileId(null);
  }, [closeView, sessionSplit, setSplitFocus, setWorkspaceFileId]);
  const workspaceActions = useWorkspaceActions(revealChat, handleSelectSession, handleSelectSideChat, handleNewSession);
  const openView = () => {
    noteSessionNavigation();
    invalidateWorkspaceRestore();
    setActiveTopPanel(null);
    setMobileToolbarMoreOpen(false);
    if (isMobile) {
      setSidebarOpen(false);
      setRightPanelOpen(false);
    }
    setViewSidebarOpen(false);
    overlay.show();
  };
  // Entering the root explicitly and opening it after lazy discovery both
  // start a fresh draft. A late restore must not obscure that draft.
  const viewWasOpen = useRef(false);
  useLayoutEffect(() => {
    const entering = overlay.open && !viewWasOpen.current;
    viewWasOpen.current = overlay.open;
    if (!entering && !(overlay.open && selectedSession)) return;
    invalidateWorkspaceRestore();
    setWorkspaceFileId(null);
    skipWorkspaceRestoreRef.current = !activeCwd;
    setInitialSessionRestored(true);
    const targetCwd = selectedSession?.cwd || newSessionCwd || activeCwd || null;
    if (selectedSession) {
      clearTabOpenSession(selectedSession.id);
      const draftId = typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      const draftKey = targetCwd ? newSessionDraftKeyFor(draftId, targetCwd) : null;
      if (targetCwd && draftKey) rekeyDraft(parkedNewSessionDraftKey(targetCwd), draftKey);
      setNewSessionDraftId(draftId);
      activeNewSessionDraftKeyRef.current = draftKey;
      setSelectedSession(null);
      setNewSessionCwd(targetCwd);
      if (targetCwd) setActiveCwd(targetCwd);
      setSessionKey((k) => k + 1);
    }
    if (targetCwd) setTabOpenNewSession(targetCwd);
    router.replace(typeof window !== "undefined" ? window.location.pathname : "/", { scroll: false });
  }, [overlay.open, selectedSession, activeCwd, newSessionCwd, invalidateWorkspaceRestore, router, activeNewSessionDraftKeyRef, setActiveCwd, setInitialSessionRestored, setNewSessionCwd, setNewSessionDraftId, setSelectedSession, setSessionKey, setWorkspaceFileId, skipWorkspaceRestoreRef]);

  return { workspaceActions, openView, revealChat };
}

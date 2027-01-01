import { useCallback } from "react";
import { clearTabOpenSession } from "@web/storage/tab-session";
import { newSessionDraftKeyFor, parkedNewSessionDraftKey, rekeyDraft } from "@web/storage/draft-store";
import type { SessionInfo } from "@pi-web-desktop/session-content/types";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useNavigationState } from "./useNavigationState";
import type { useTopPanels } from "../panels/useTopPanels";
import type { useSideTabRestore } from "./useSideTabRestore";
import type { useWorkspaceRestore } from "../bootstrap/useWorkspaceRestore";
import type { useSessionNavigation } from "./useSessionNavigation";

export function useSessionChanges({ initialization, selection, navigation, panels, sideRestore, restoration, navigationActions }: {
  initialization: ReturnType<typeof useAppInitialization>;
  selection: ReturnType<typeof useSessionSelection>;
  navigation: ReturnType<typeof useNavigationState>;
  panels: ReturnType<typeof useTopPanels>;
  sideRestore: ReturnType<typeof useSideTabRestore>;
  restoration: ReturnType<typeof useWorkspaceRestore>;
  navigationActions: ReturnType<typeof useSessionNavigation>;
}) {
  const { router } = initialization;
  const { setSelectedSession, selectedSessionRef } = selection;
  const {
    setNewSessionCwd, setNewSessionDraftId, activeNewSessionDraftKeyRef, setRefreshKey, setSessionKey,
  } = navigation;
  const { setActiveTopPanel } = panels;
  const { initialLinkedSessionId, setInitialSessionRestored } = sideRestore;
  const { skipWorkspaceRestoreRef, invalidateWorkspaceRestore } = restoration;
  const { handleSelectSession } = navigationActions;

  const handleSessionForked = useCallback((newSessionId: string, session?: SessionInfo) => {
    if (session) {
      // A fork into another folder is another project's session: opened as a
      // pick from the list, so the shell adopts its project before the sidebar
      // reports the new cwd (which would otherwise close it as stale).
      setRefreshKey((k) => k + 1);
      handleSelectSession(session);
      return;
    }
    invalidateWorkspaceRestore();
    activeNewSessionDraftKeyRef.current = null;
    setRefreshKey((k) => k + 1);
    setSessionKey((k) => k + 1);
    setNewSessionCwd(null);
    setSelectedSession((prev) => ({
      ...(prev ?? { path: "", cwd: "", created: "", modified: "", messageCount: 0, firstMessage: "" }),
      id: newSessionId,
      transient: false,
    }));
    router.replace(`?session=${encodeURIComponent(newSessionId)}`, { scroll: false });
  }, [handleSelectSession, invalidateWorkspaceRestore, router, activeNewSessionDraftKeyRef, setNewSessionCwd, setRefreshKey, setSelectedSession, setSessionKey]);

  // The sidebar calls this when the initial session is not in its list.
  const handleInitialRestoreDone = useCallback(() => {
    setInitialSessionRestored(true);
    if (initialLinkedSessionId) skipWorkspaceRestoreRef.current = true;
  }, [initialLinkedSessionId, setInitialSessionRestored, skipWorkspaceRestoreRef]);

  const handleSessionDeleted = useCallback((sessionId: string) => {
    invalidateWorkspaceRestore();
    setRefreshKey((k) => k + 1);
    // The DELETE can outlive a session switch: this callback's captured
    // selectedSession is from the delete click. Read the latest selection
    // and only fall back to the empty composer when the user is still on
    // the deleted session at the moment removal completes.
    const active = selectedSessionRef.current;
    if (active?.id === sessionId) {
      clearTabOpenSession(sessionId);
      const cwd = active.cwd;
      const draftId = typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      const draftKey = cwd ? newSessionDraftKeyFor(draftId, cwd) : null;
      // What was left unsent in this cwd, as for New.
      if (cwd && draftKey) rekeyDraft(parkedNewSessionDraftKey(cwd), draftKey);
      setNewSessionDraftId(draftId);
      activeNewSessionDraftKeyRef.current = draftKey;
      setSelectedSession(null);
      setNewSessionCwd(cwd ?? null);
      setSessionKey((k) => k + 1);
      setActiveTopPanel((panel) => panel === "debug" ? panel : null);
      router.replace(cwd ? `?cwd=${encodeURIComponent(cwd)}` : (typeof window !== "undefined" ? window.location.pathname : "/"), { scroll: false });
    }
  }, [invalidateWorkspaceRestore, router, activeNewSessionDraftKeyRef, selectedSessionRef, setActiveTopPanel, setNewSessionCwd, setNewSessionDraftId, setRefreshKey, setSelectedSession, setSessionKey]);

  return { handleSessionDeleted, handleInitialRestoreDone, handleSessionForked };
}

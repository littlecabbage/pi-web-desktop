import { useCallback } from "react";
import { flushSync } from "react-dom";
import { useGlobalKeyboardShortcuts } from "@web/platform/useKeyboardShortcuts";
import type { SelectSessionOptions } from "@web/workspace/sidebar/sidebar-types";
import { noteSessionNavigation } from "@web/client/session-view-prefetch";
import { getDraft, newSessionDraftKeyFor, parkedNewSessionDraftKey, rekeyDraft } from "@web/storage/draft-store";
import type { NewSessionOptions } from "@web/workspace/projects/new-session-context";
import { workspaceKeyOf } from "@web/storage/workspace-memory";
import type { SessionInfo } from "@pi-web-desktop/session-content/types";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useNavigationState } from "./useNavigationState";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useToolbarFeed } from "../toolbar/useToolbarFeed";
import type { useTopPanels } from "../panels/useTopPanels";
import type { useLayoutActions } from "../layout/useLayoutActions";
import type { useWorkspaceTabs } from "@web/workspace/tabs/useWorkspaceTabs";
import type { useFileWorkspace } from "./useFileWorkspace";
import type { useSideTabRestore } from "./useSideTabRestore";
import type { useWorkspaceRestore } from "../bootstrap/useWorkspaceRestore";

export function useSessionNavigation({
  initialization, selection, navigation, layout, toolbar, panels, layoutActions, workspaceState, fileWorkspace,
  sideRestore, restoration,
}: {
  initialization: ReturnType<typeof useAppInitialization>;
  selection: ReturnType<typeof useSessionSelection>;
  navigation: ReturnType<typeof useNavigationState>;
  layout: ReturnType<typeof usePanelLayout>;
  toolbar: ReturnType<typeof useToolbarFeed>;
  panels: ReturnType<typeof useTopPanels>;
  layoutActions: ReturnType<typeof useLayoutActions>;
  workspaceState: ReturnType<typeof useWorkspaceTabs>;
  fileWorkspace: ReturnType<typeof useFileWorkspace>;
  sideRestore: ReturnType<typeof useSideTabRestore>;
  restoration: ReturnType<typeof useWorkspaceRestore>;
}) {
  const { router, isMobile } = initialization;
  const { selectedSession, setSelectedSession } = selection;
  const {
    newSessionCwd, setNewSessionCwd, setNewSessionDraftId, activeNewSessionDraftKeyRef, sidebarControlRef,
    newSessionBarFocusRef, newSessionChoicesRef, setCarriedNewSessionChoices, setRefreshKey, setSessionKey,
    setSearchTarget,
  } = navigation;
  const { sidebarOpen, setSidebarOpen, setViewSidebarOpen } = layout;
  const { chatInputRef } = toolbar;
  const { setActiveTopPanel } = panels;
  const { handleSidebarToggle } = layoutActions;
  const { activeCwd, setActiveCwd, activeProjectKeyRef } = workspaceState;
  const { changeFileWorkspace } = fileWorkspace;
  const { setInitialSessionRestored } = sideRestore;
  const {
    suppressCwdBumpRef, skipWorkspaceRestoreRef, invalidateWorkspaceRestore, restoreWorkspaceContext,
  } = restoration;

  const handleCwdChange = useCallback((
    cwd: string | null,
    projectRoot?: string | null,
    projectKey?: string | null,
  ) => {
    invalidateWorkspaceRestore();
    const currentFreshCwd = newSessionCwd ?? activeCwd;
    setActiveCwd(cwd);
    // Skip if cwd is null (initial mount).
    if (!cwd) return;
    const skipWorkspaceRestore = skipWorkspaceRestoreRef.current;
    skipWorkspaceRestoreRef.current = false;
    const newProject = projectKey ?? projectRoot ?? cwd;
    const currentProject = activeProjectKeyRef.current
      ?? (selectedSession ? workspaceKeyOf(selectedSession) : null);
    activeProjectKeyRef.current = newProject;

    // Keep the project identity in sync during the initial URL restore without
    // remounting the just-created or restored chat.
    if (suppressCwdBumpRef.current) {
      suppressCwdBumpRef.current = false;
      return;
    }
    // The server may hydrate a normalized key after a custom cwd is already
    // active. Updating identity for the exact same cwd is not a user switch.
    if (currentFreshCwd === cwd && currentProject !== newProject) return;
    // Existing sessions stay open when the worktree selector moves within the
    // same project. A fresh composer must remount when its effective cwd moves,
    // otherwise its already-created runtime would keep sending to the old cwd.
    if (
      currentProject === newProject
      && (selectedSession !== null || currentFreshCwd === cwd)
    ) {
      return;
    }
    // Close any session that belongs to a different project — it no longer
    // matches the selected project directory.
    const previousDraftKey = activeNewSessionDraftKeyRef.current;
    if (previousDraftKey && currentFreshCwd) {
      rekeyDraft(previousDraftKey, parkedNewSessionDraftKey(currentFreshCwd));
    }
    const draftId = typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    const draftKey = newSessionDraftKeyFor(draftId, cwd);
    rekeyDraft(parkedNewSessionDraftKey(cwd), draftKey);
    setNewSessionDraftId(draftId);
    activeNewSessionDraftKeyRef.current = draftKey;
    setSelectedSession(null);
    setNewSessionCwd((prev) => {
      if (prev && prev !== cwd) return null;
      return prev;
    });
    setSessionKey((k) => k + 1);
    // The debug panel stays open across the switch: it follows whichever session is shown.
    setActiveTopPanel((panel) => panel === "debug" ? panel : null);
    if (currentProject !== newProject) {
      // Keep #281's project isolation, but park each workspace's file tabs
      // instead of discarding them so they return when the user switches back.
      changeFileWorkspace(currentProject, newProject);
      // Restore the workspace we switched to: its last open session, or keep
      // the default welcome page when none is remembered.
      if (!skipWorkspaceRestore) restoreWorkspaceContext(newProject, cwd);
    }
    router.replace(typeof window !== "undefined" ? window.location.pathname : "/", { scroll: false });
  }, [activeCwd, changeFileWorkspace, invalidateWorkspaceRestore, newSessionCwd, router, selectedSession, restoreWorkspaceContext, activeNewSessionDraftKeyRef, activeProjectKeyRef, setActiveCwd, setActiveTopPanel, setNewSessionCwd, setNewSessionDraftId, setSelectedSession, setSessionKey, skipWorkspaceRestoreRef, suppressCwdBumpRef]);

  const handleSelectSession = useCallback((session: SessionInfo, isRestore = false, entryId?: string, blockIndex?: number, options?: SelectSessionOptions) => {
    // A sidebar pick still waiting for its view yields to this one.
    noteSessionNavigation();
    setSearchTarget(entryId ? { sessionId: session.id, entryId, blockIndex } : null);
    invalidateWorkspaceRestore();
    const activeDraftKey = activeNewSessionDraftKeyRef.current;
    const activeDraftCwd = newSessionCwd ?? (selectedSession === null ? activeCwd : null);
    if (activeDraftKey && activeDraftCwd) {
      rekeyDraft(activeDraftKey, parkedNewSessionDraftKey(activeDraftCwd));
    }
    activeNewSessionDraftKeyRef.current = null;
    // Adopt an explicitly selected session before the sidebar reports its cwd.
    const projectKey = workspaceKeyOf(session);
    if (activeProjectKeyRef.current !== projectKey) {
      changeFileWorkspace(activeProjectKeyRef.current, projectKey);
      setActiveTopPanel((panel) => panel === "debug" ? panel : null);
    }
    activeProjectKeyRef.current = projectKey;
    // Re-clicking the already-open session must not remount the chat and
    // re-run the full load/positioning cycle. Only skip when the effective
    // cwd context already matches — otherwise a pending cwd move still needs
    // the full re-select flow.
    if (!isRestore && selectedSession) {
      const sameProject =
        workspaceKeyOf(selectedSession) === workspaceKeyOf(session);
      if (selectedSession.id === session.id && sameProject) {
        if (isMobile) setSidebarOpen(false);
        return;
      }
    }
    setNewSessionCwd(null);
    setSelectedSession(session);
    setSessionKey((k) => k + 1);
    setInitialSessionRestored(true);
    // On mobile, collapse the overlay drawer so the chat is revealed after pick
    // (unless the sidebar still has something to show: a fork's row and toast).
    if (isMobile && !isRestore && !options?.keepSidebarOpen) setSidebarOpen(false);
    if (isRestore) {
      // Suppress the redundant sessionKey bump that would come from the
      // onCwdChange effect firing after setSelectedCwd in the sidebar
      suppressCwdBumpRef.current = true;
    }
    // Preserve the other query parameters when restoring the current session.
    // Tab-memory restore lands on `/` and must write `?session=` so reload
    // and copy-link keep this session.
    if (!isRestore || new URLSearchParams(window.location.search).get("session") !== session.id) {
      router.replace(`?session=${encodeURIComponent(session.id)}`, { scroll: false });
    }
  }, [activeCwd, changeFileWorkspace, invalidateWorkspaceRestore, router, isMobile, newSessionCwd, selectedSession, activeNewSessionDraftKeyRef, activeProjectKeyRef, setActiveTopPanel, setInitialSessionRestored, setNewSessionCwd, setSearchTarget, setSelectedSession, setSessionKey, setSidebarOpen, suppressCwdBumpRef]);

  const handleNewSession = useCallback((sessionId: string, cwd: string, projectKey?: string | null, options?: NewSessionOptions) => {
    noteSessionNavigation();
    invalidateWorkspaceRestore();
    const draftKey = newSessionDraftKeyFor(sessionId, cwd);
    // Leaving a fresh composer for another cwd parks its draft there, as a
    // workspace switch does; New in the same cwd still starts empty. The bar
    // above the composer moves the composer instead: its draft (the live
    // text, as promoteNewSession takes it) and its model picks go along.
    const activeDraftKey = activeNewSessionDraftKeyRef.current;
    const activeDraftCwd = newSessionCwd ?? (selectedSession === null ? activeCwd : null);
    if (options?.carryComposer && selectedSession === null && activeDraftKey) {
      const input = chatInputRef.current;
      if (input) input.rekeyDraft(activeDraftKey, draftKey);
      else rekeyDraft(activeDraftKey, draftKey);
      setCarriedNewSessionChoices(newSessionChoicesRef.current);
    } else if (activeDraftKey && activeDraftCwd && activeDraftCwd !== cwd) {
      rekeyDraft(activeDraftKey, parkedNewSessionDraftKey(activeDraftCwd));
    }
    // Adopt the target project before the sidebar reports its cwd, as an
    // explicit session pick does. Without a key (Ctrl+Alt+N) the current cwd
    // keeps its project.
    const targetProject = projectKey ?? (cwd === activeCwd ? activeProjectKeyRef.current : null) ?? cwd;
    if (activeProjectKeyRef.current !== targetProject) {
      changeFileWorkspace(activeProjectKeyRef.current, targetProject);
    }
    activeProjectKeyRef.current = targetProject;
    // A draft parked in this cwd comes back, unless one was carried here: it
    // stays parked for the next time, never merged into what was carried.
    if (!getDraft(draftKey)) rekeyDraft(parkedNewSessionDraftKey(cwd), draftKey);
    activeNewSessionDraftKeyRef.current = draftKey;
    setNewSessionDraftId(sessionId);
    setSelectedSession(null);
    setNewSessionCwd(cwd);
    setSessionKey((k) => k + 1);
    setActiveTopPanel((panel) => panel === "debug" ? panel : null);
    if (isMobile) setSidebarOpen(false);
    router.replace(`?cwd=${encodeURIComponent(cwd)}`, { scroll: false });
    // The fresh composer takes the caret once it renders (#1313), unless the
    // move came from the new-session bar, whose control keeps focus instead
    // (newSessionBarFocusRef), or a phone would raise the keyboard for it.
    // A dialog still open over the page (Ctrl+Alt+N under Settings) keeps it.
    if (!isMobile && !newSessionBarFocusRef.current) {
      requestAnimationFrame(() => {
        if (document.activeElement?.closest("[aria-modal='true']")) return;
        chatInputRef.current?.focus();
      });
    }
  }, [activeCwd, changeFileWorkspace, invalidateWorkspaceRestore, isMobile, newSessionCwd, router, selectedSession, activeNewSessionDraftKeyRef, activeProjectKeyRef, chatInputRef, newSessionBarFocusRef, newSessionChoicesRef, setActiveTopPanel, setCarriedNewSessionChoices, setNewSessionCwd, setNewSessionDraftId, setSelectedSession, setSessionKey, setSidebarOpen]);

  // Global keyboard shortcuts (handles Esc, Ctrl+Alt+N etc.)
  // Ctrl+Alt+N is the sidebar's "+": it starts where that button would, the
  // project's root in place of a removed worktree's folder (#1875).
  useGlobalKeyboardShortcuts({
    onNewSession: (cwd: string) => {
      if (!sidebarControlRef.current?.startNewSession()) handleNewSession(`kb-${Date.now()}`, cwd);
    },
    onSearch: openSessionSearch,
    activeCwd,
  });

  // Called by ChatWindow when a new session gets its real id from pi. The
  // client-built row lacks the server's projectKey, which handleCwdChange's
  // same-project check reads: the sidebar's reload brings it in
  // (handleSessionsChange), as it does after a fork and at a run's end.
  const handleSessionCreated = useCallback((session: SessionInfo, sourceDraftKey: string) => {
    setRefreshKey((k) => k + 1);
    if (activeNewSessionDraftKeyRef.current !== sourceDraftKey) return;
    invalidateWorkspaceRestore();
    activeNewSessionDraftKeyRef.current = null;
    setNewSessionCwd(null);
    setSelectedSession(session);
    router.replace(`?session=${encodeURIComponent(session.id)}`, { scroll: false });
  }, [invalidateWorkspaceRestore, router, activeNewSessionDraftKeyRef, setNewSessionCwd, setRefreshKey, setSelectedSession]);
  function openSessionSearch() {
    // The shared search input must become visible while the click can still
    // focus the keyboard on mobile.
    flushSync(() => {
      setViewSidebarOpen(true);
      if (!sidebarOpen) handleSidebarToggle();
      sidebarControlRef.current?.openSessionSearch();
    });
  }

  return {
    handleSelectSession, handleNewSession, handleCwdChange, handleSessionCreated, openSessionSearch,
  };
}

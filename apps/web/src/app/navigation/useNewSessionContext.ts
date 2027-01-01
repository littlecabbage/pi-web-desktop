import { useCallback, useRef, useLayoutEffect } from "react";
import type { NewSessionContextControl } from "@web/workspace/projects/NewSessionContextBar";
import { newSessionDraftKeyFor } from "@web/storage/draft-store";
import type { NewSessionTarget, ProjectChoice } from "@web/workspace/projects/new-session-context";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useNavigationState } from "./useNavigationState";
import type { useWorkspaceTabs } from "@web/workspace/tabs/useWorkspaceTabs";

export function useNewSessionContext(
  selection: ReturnType<typeof useSessionSelection>,
  navigation: ReturnType<typeof useNavigationState>,
  workspaceState: ReturnType<typeof useWorkspaceTabs>,
) {
  const { selectedSession } = selection;
  const {
    newSessionCwd, newSessionDraftId, activeNewSessionDraftKeyRef, sidebarControlRef, newSessionMoveRef,
    newSessionBarFocusRef,
  } = navigation;
  const { activeCwd } = workspaceState;

  // Show chat area if a session is selected, or if we have a cwd to start a new session in
  const effectiveNewSessionCwd = newSessionCwd ?? (selectedSession === null && activeCwd ? activeCwd : null);
  const newSessionDraftKey = selectedSession === null && effectiveNewSessionCwd
    ? newSessionDraftKeyFor(newSessionDraftId, effectiveNewSessionCwd)
    : null;
  useLayoutEffect(() => {
    activeNewSessionDraftKeyRef.current = newSessionDraftKey;
  }, [newSessionDraftKey, activeNewSessionDraftKeyRef]);

  // The bar above a fresh composer. Only a fresh composer moves, and only
  // somewhere else: the folder in use would remount it for nothing. The
  // control the move came from takes focus in the bar of the new composer.
  const handlePickNewSessionContext = useCallback((target: NewSessionTarget, from: NewSessionContextControl) => {
    if (selectedSession !== null || !effectiveNewSessionCwd || target.cwd === effectiveNewSessionCwd) return;
    newSessionBarFocusRef.current = from;
    // A worktree just created already left its move, with the branch.
    if (target.projectKey && target.projectRoot && newSessionMoveRef.current?.cwd !== target.cwd) {
      newSessionMoveRef.current = { cwd: target.cwd, project: { key: target.projectKey, root: target.projectRoot }, branch: null };
    }
    sidebarControlRef.current?.startNewSessionIn({ ...target, carryComposer: true });
  }, [effectiveNewSessionCwd, selectedSession, newSessionBarFocusRef, newSessionMoveRef, sidebarControlRef]);
  // The folder picker answers later: its pick runs the newest closure, guard included.
  const pickNewSessionContextRef = useRef(handlePickNewSessionContext);
  pickNewSessionContextRef.current = handlePickNewSessionContext;
  const handleOpenFolderForNewSession = useCallback((opener: HTMLElement | null) => {
    sidebarControlRef.current?.openFolderForNewSession((target) => pickNewSessionContextRef.current(target, "project"), opener);
  }, [sidebarControlRef]);
  const handleDefaultDirectoryForNewSession = useCallback(() => {
    sidebarControlRef.current?.openDefaultDirectoryForNewSession((target) => pickNewSessionContextRef.current(target, "project"));
  }, [sidebarControlRef]);
  // The page shown before a project is picked: each choice starts a new
  // session in its folder, as a group's "+" does.
  const startNewSessionHere = useCallback((target: NewSessionTarget) => {
    sidebarControlRef.current?.startNewSessionIn(target);
  }, [sidebarControlRef]);
  const handleStarterProject = useCallback(() => {
    sidebarControlRef.current?.openStarterProjectForNewSession(startNewSessionHere);
  }, [startNewSessionHere, sidebarControlRef]);
  const handleEmptyProject = useCallback(() => {
    sidebarControlRef.current?.openDefaultDirectoryForNewSession(startNewSessionHere);
  }, [startNewSessionHere, sidebarControlRef]);
  const handleOpenFolderProject = useCallback((opener: HTMLElement) => {
    sidebarControlRef.current?.openFolderForNewSession(startNewSessionHere, opener);
  }, [startNewSessionHere, sidebarControlRef]);
  const handleRefreshNewSessionWorktrees = useCallback(() => {
    sidebarControlRef.current?.refreshWorktrees();
  }, [sidebarControlRef]);
  const handleCreateNewSessionWorktree = useCallback(async (project: ProjectChoice, branch: string) => {
    const control = sidebarControlRef.current;
    if (!control) throw new Error("The session sidebar is not mounted");
    const result = await control.createWorktree(project, branch);
    // The bar moves there next, before any report lists it.
    if ("path" in result) newSessionMoveRef.current = { cwd: result.path, project, branch };
    return result;
  }, [newSessionMoveRef, sidebarControlRef]);
  const handleNewSessionBarFocusDone = useCallback(() => {
    newSessionBarFocusRef.current = null;
  }, [newSessionBarFocusRef]);

  return {
    effectiveNewSessionCwd, handlePickNewSessionContext, handleOpenFolderForNewSession,
    handleDefaultDirectoryForNewSession, handleRefreshNewSessionWorktrees, handleCreateNewSessionWorktree,
    handleNewSessionBarFocusDone, newSessionDraftKey, startNewSessionHere, handleStarterProject,
    handleEmptyProject, handleOpenFolderProject,
  };
}

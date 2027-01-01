import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import { useEffect, useImperativeHandle, useCallback, useMemo, useRef } from "react";
import type { SessionInfo } from "@pi-web-desktop/session-content/types";
import type { SessionFamily } from "@pi-web-desktop/contracts/session-family";
import { SELECT_WAIT_MS, prefetchSessionView, prefetchSessionViewOnHover, selectWhenSessionViewReady } from "@web/client/session-view-prefetch";
import { initialProjectRoot } from "@web/workspace/projects/project-groups";
import { worktreeCreateFailure } from "@web/workspace/sidebar/sidebar-actions";
import { shortenPath } from "@pi-web-desktop/component-sdk/display-path";
import { newSessionCwdIsGone, newSessionCwdOf, projectForCwd, type NewSessionTarget, type ProjectChoice } from "@web/workspace/projects/new-session-context";
import type { DesktopFilesView } from "../files/explorer/DesktopFiles";
import type { WorktreeRemoval } from "../projects/ProjectWorktreePicker";
import { errorMessage } from "@pi-web-desktop/contracts/errors";
import type { SelectSessionOptions, Props, ProjectSelection } from "./sidebar-types";
import { focusedElement } from "./sidebar-focus";
import type { useProjectPicker } from "./useProjectPicker";
import type { useSidebarPanels } from "./useSidebarPanels";
import type { useSidebarFeedback } from "./useSidebarFeedback";
import type { useSidebarCatalog } from "./useSidebarCatalog";

/** Temporary id for a session that does not exist yet: pi is spawned lazily
 *  when the user sends the first message, so no backend call is needed. */
function createTempSessionId(): string {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export function useProjectNavigation({ props, projectPicker, sidebarPanels, feedback, catalog }: {
  props: Props;
  projectPicker: ReturnType<typeof useProjectPicker>;
  sidebarPanels: ReturnType<typeof useSidebarPanels>;
  feedback: ReturnType<typeof useSidebarFeedback>;
  catalog: ReturnType<typeof useSidebarCatalog>;
}) {
  const {
    selectedSessionId, onSelectSession, onSelectSideChat, onNewSession, controlRef, initialSessionId,
    initialSessionLinked, skipInitialProjectSelection, onInitialRestoreDone, selectedCwd: selectedCwdProp,
    onCwdChange, onDesktopFilesOpen,
  } = props;
  const {
    t, selectedCwd, setSelectedCwd, worktreeState, removedCwd, currentWorktreePath, reloadWorktrees,
    addListedWorktree,
  } = projectPicker;
  const { setFileSearchOpen, setChangesCollapsed, hasGraph, setDesktopFilesView } = sidebarPanels;
  const {
    mountedSessionIdRef, showToast, validatedProject, openFolderForNewSession,
    openDefaultDirectoryForNewSession, openStarterProjectForNewSession, rememberProject,
  } = feedback;
  const { applyUiStateRequest, allSessions, setAllSessions, loading, detailsSettled } = catalog;

  const restoredRef = useRef(false);

  /** Resolve both display root and stable identity from server-provided data. */
  const projectFor = useCallback((cwd: string | null): ProjectSelection | null => (
    cwd ? projectForCwd(cwd, { validated: validatedProject, listing: worktreeState, sessions: allSessions }) : null
  ), [validatedProject, worktreeState, allSessions]);

  // The project of the sidebar's cwd: the files tab shows it, and its group in
  // the sessions tab exists even before it has a session.
  const selectedProject = useMemo(() => projectFor(selectedCwd), [projectFor, selectedCwd]);

  // A worktree/session refresh can hydrate the stable key without changing
  // cwd, so notify when either changes. The parent treats same-cwd key changes
  // as identity hydration rather than a workspace switch.
  const lastNotifiedProjectRef = useRef<{ cwd: string | null; key: string | null } | null>(null);
  useEffect(() => {
    const project = projectFor(selectedCwd);
    const previous = lastNotifiedProjectRef.current;
    if (previous?.cwd === selectedCwd && previous.key === (project?.key ?? null)) return;
    lastNotifiedProjectRef.current = { cwd: selectedCwd, key: project?.key ?? null };
    onCwdChange?.(
      selectedCwd,
      project?.root ?? null,
      project?.key ?? null,
    );
  }, [selectedCwd, onCwdChange, projectFor]);

  // Sync the worktree switcher to the selected session's cwd. Sessions of all
  // worktrees in a project share one group, so clicking a session from another
  // worktree should move the effective cwd there. Only fires when the prop
  // value changes, so a manual switcher change is not snapped back. The prop
  // goes null when the shell switches project from here; forgetting the last
  // value then lets a restored session in a worktree that was synced before
  // move the cwd again, so the files tab shows the checkout the chat uses.
  const lastSyncedCwdPropRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedCwdProp) {
      lastSyncedCwdPropRef.current = null;
      return;
    }
    if (selectedCwdProp !== lastSyncedCwdPropRef.current) {
      lastSyncedCwdPropRef.current = selectedCwdProp;
      setSelectedCwd(selectedCwdProp);
    }
  }, [selectedCwdProp, setSelectedCwd]);

  // Auto-select cwd and restore session from URL on first load
  useEffect(() => {
    if (loading || skipInitialProjectSelection) return;

    if (selectedCwd === null) {
      // If restoring a session, set cwd to match that session
      if (initialSessionId && !restoredRef.current) {
        restoredRef.current = true;
        const target = allSessions.find((s) => s.id === initialSessionId);
        if (target) {
          setSelectedCwd(target.cwd);
          onSelectSession(target, true);
          return;
        }
        // Session not found — notify parent so it can show the placeholder
        onInitialRestoreDone?.();
        if (initialSessionLinked) showToast(t("sidebar.sessionNotFound"));
      }
      // A new tab waits for the details, asked for at once then; a link to a
      // session that is gone keeps picking from the summary.
      const root = initialProjectRoot(allSessions, Boolean(initialSessionId) || detailsSettled);
      if (root) setSelectedCwd(root);
    }
  }, [loading, allSessions, selectedCwd, initialSessionId, initialSessionLinked, skipInitialProjectSelection, detailsSettled, onSelectSession, onInitialRestoreDone, showToast, t, setSelectedCwd]);

  // Both pickers create through here: the worktree is listed at once, so
  // projectFor() keeps it in the project before the refetch lands, and
  // listed even when nobody moves there. The picker moves there itself.
  const createWorktree = useCallback(async (project: ProjectChoice, branch: string): Promise<{ path: string } | { error: string }> => {
    try {
      const res = await fetch("/api/worktrees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cwd: project.root, branch }),
      });
      const data = await res.json().catch(() => ({})) as { path?: string; error?: string; code?: string; branch?: string; worktreePath?: string };
      if (!res.ok || data.error || !data.path) {
        const failure = worktreeCreateFailure(data, res.status);
        return "key" in failure
          ? { error: t(failure.key, { ...failure.params, path: shortenPath(failure.params.path) }) }
          : failure;
      }
      const path = data.path;
      addListedWorktree(project.key, { path, branch, isMain: false });
      reloadWorktrees();
      return { path };
    } catch (e) {
      return { error: errorMessage(e) };
    }
  }, [t, addListedWorktree, reloadWorktrees]);

  // The files tab's remove button. A checkout with changes answers "dirty",
  // and the picker asks before retrying with force.
  const handleRemoveWorktree = useCallback(async (project: ProjectChoice, path: string, force: boolean): Promise<WorktreeRemoval> => {
    try {
      const res = await fetch("/api/worktrees", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cwd: project.root, path, force }),
      });
      const data = await res.json().catch(() => ({})) as { error?: string; dirty?: boolean };
      if (!res.ok) {
        if (data.dirty && !force) return "dirty";
        return { error: data.error ?? `HTTP ${res.status}` };
      }
      if (currentWorktreePath === path) setSelectedCwd(project.root);
      reloadWorktrees();
      return "removed";
    } catch (e) {
      return { error: errorMessage(e) };
    }
  }, [currentWorktreePath, reloadWorktrees, setSelectedCwd]);

  // The files tab's picks move the sidebar's cwd, with the identity the
  // picker read from the project list or the worktree listing: a pinned
  // project without sessions keeps its server key, as in startNewSessionIn.
  const handleFilesPick = useCallback((target: NewSessionTarget) => {
    rememberProject(target);
    setSelectedCwd(target.cwd);
  }, [rememberProject, setSelectedCwd]);

  // Clicking a session moves the effective cwd to that session's worktree.
  // Done on the click path (not via the selectedCwd prop sync) so it also
  // works when the prop value won't change — e.g. re-clicking the already
  // open session after manually switching worktrees.
  // Another session opens once its view is read (apps/web/src/client/session-view-prefetch.ts),
  // so the chat shows the old session until it can show the new one instead of
  // a "Loading session..." frame. The cwd moves with the pick, not before it.
  const handleSelectSessionFromList = useCallback((s: SessionInfo, entryId?: string, blockIndex?: number, options?: SelectSessionOptions) => {
    const select = () => {
      setAllSessions((current) => current.some((session) => session.id === s.id) ? current : [s, ...current]);
      if (s.cwd) setSelectedCwd(s.cwd);
      onSelectSession(s, false, entryId, blockIndex, options);
    };
    if (s.id === mountedSessionIdRef.current) select();
    else selectWhenSessionViewReady(s.id, select, SELECT_WAIT_MS, Date.parse(s.modified));
  }, [onSelectSession, setAllSessions, mountedSessionIdRef, setSelectedCwd]);

  // A row the pointer rests on, or presses, is read ahead. Never the open
  // session: its view is cached when the chat leaves it, wider than a read.
  const handlePrefetchFamily = useCallback((family: SessionFamily, immediate: boolean) => {
    const id = family.root.id;
    if (id === mountedSessionIdRef.current) return;
    if (immediate) void prefetchSessionView(id);
    else prefetchSessionViewOnHover(id);
  }, [mountedSessionIdRef]);

  // Every "new session" goes through here. The cwd moves first, on the click
  // path like a session pick, and the shell gets the target's project so it
  // adopts it up front: a session in another project closes the previous
  // project's file tabs instead of being mistaken for identity hydration.
  const startNewSessionIn = useCallback(({ cwd, projectKey, projectRoot, carryComposer }: NewSessionTarget) => {
    // A worktree without sessions has no other source of identity yet.
    rememberProject({ cwd, projectKey, projectRoot });
    setSelectedCwd(cwd);
    onNewSession?.(createTempSessionId(), cwd, projectKey, carryComposer ? { carryComposer: true } : undefined);
  }, [onNewSession, rememberProject, setSelectedCwd]);
  // The handle below is made once: it calls the newest closure.
  const startNewSessionInRef = useRef(startNewSessionIn);
  startNewSessionInRef.current = startNewSessionIn;

  const openSessionRef = useRef<(sessionId: string) => boolean>(() => false);
  openSessionRef.current = (sessionId) => {
    const session = allSessions.find((item) => item.id === sessionId);
    if (!session) return false;
    if (session.relation?.kind === "side" && session.id !== selectedSessionId) onSelectSideChat(session);
    else handleSelectSessionFromList(session);
    return true;
  };

  const startNewSessionRef = useRef<() => boolean>(() => false);
  const openSessionSearchRef = useRef<() => void>(() => {});

  const openDesktopFiles = useCallback((view: DesktopFilesView) => {
    if (view === "graph" && !hasGraph) return;
    setDesktopFilesView(view);
    setChangesCollapsed(view !== "changes");
    if (view !== "files") setFileSearchOpen(false);
    onDesktopFilesOpen?.();
  }, [hasGraph, onDesktopFilesOpen, setChangesCollapsed, setDesktopFilesView, setFileSearchOpen]);

  useImperativeHandle(controlRef, () => ({
    openDesktopFiles,
    startNewSessionIn: (target) => startNewSessionInRef.current(target),
    startNewSession: () => startNewSessionRef.current(),
    openSession: (sessionId) => openSessionRef.current(sessionId),
    openSessionSearch: () => openSessionSearchRef.current(),
    pinProject: applyUiStateRequest,
    openFolderForNewSession,
    openDefaultDirectoryForNewSession,
    openStarterProjectForNewSession,
    refreshWorktrees: reloadWorktrees,
    createWorktree,
  }), [applyUiStateRequest, createWorktree, openDesktopFiles, openDefaultDirectoryForNewSession, openFolderForNewSession, openStarterProjectForNewSession, reloadWorktrees]);

  // Where the "+" buttons start: the sidebar's cwd, or its project's root
  // once the cwd is known to be a removed worktree, its folder gone (#1875)
  // or still standing (#1925).
  const newSessionCwd = newSessionCwdOf(selectedCwd, removedCwd, selectedProject?.root);
  // That folder is itself gone when no repository could be traced (a worktree
  // outside `<repo>-worktrees/`, a removed plain folder): ask for one instead,
  // as the composer's "Open another project…" does. Cancel changes nothing.
  const newSessionCwdGone = newSessionCwdIsGone(selectedCwd, removedCwd, selectedProject?.root);
  const askFolderForNewSession = useCallback((opener: HTMLElement | null) => {
    openFolderForNewSession((target) => startNewSessionInRef.current(target), opener);
  }, [openFolderForNewSession]);

  // Header "+": a new session in the sidebar's current cwd (worktree).
  // Ctrl+Alt+N calls it with no opener: focus goes back where it was.
  const handleNewSession = useCallback((opener?: HTMLElement) => {
    if (!newSessionCwd) return false;
    if (newSessionCwdGone) askFolderForNewSession(opener ?? focusedElement());
    else startNewSessionIn({ cwd: newSessionCwd });
    return true;
  }, [askFolderForNewSession, newSessionCwd, newSessionCwdGone, startNewSessionIn]);
  startNewSessionRef.current = () => handleNewSession();

  return {
    selectedProject, openSessionSearchRef, handleSelectSessionFromList, startNewSessionIn, openDesktopFiles,
    newSessionCwd, newSessionCwdGone, askFolderForNewSession, handlePrefetchFamily, restoredRef,
    createWorktree, handleRemoveWorktree, handleFilesPick, handleNewSession,
  };
}

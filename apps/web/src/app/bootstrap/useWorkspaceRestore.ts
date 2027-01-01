import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import { useCallback, useRef, useEffect } from "react";
import { forgetRequestedCwd } from "@web/app/navigation/forget-requested-cwd";
import { setTabOpenNewSession, setTabOpenSession } from "@web/storage/tab-session";
import { newSessionDraftKeyFor, parkedNewSessionDraftKey, rekeyDraft } from "@web/storage/draft-store";
import { clearLastOpen, getLastOpenSession, setLastOpenSession, workspaceKeyOf } from "@web/storage/workspace-memory";
import type { SessionInfo } from "@pi-web-desktop/session-content/types";
import { errorMessage } from "@pi-web-desktop/contracts/errors";
import { missingCwdFromBody } from "@pi-web-desktop/contracts/missing-cwd";
import type { useAppInitialization } from "./useAppInitialization";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useNavigationState } from "../navigation/useNavigationState";
import type { useWorkspaceTabs } from "@web/workspace/tabs/useWorkspaceTabs";

export function useWorkspaceRestore({ initialization, selection, navigation, workspaceState }: {
  initialization: ReturnType<typeof useAppInitialization>;
  selection: ReturnType<typeof useSessionSelection>;
  navigation: ReturnType<typeof useNavigationState>;
  workspaceState: ReturnType<typeof useWorkspaceTabs>;
}) {
  const { router, initialNavigation } = initialization;
  const { selectedSession, setSelectedSession, sessionCatalog } = selection;
  const {
    newSessionCwd, setNewSessionCwd, setNewSessionDraftId, activeNewSessionDraftKeyRef, setInitialCwdStatus,
    setInitialCwdError, setSessionKey,
  } = navigation;
  const { activeProjectKeyRef } = workspaceState;

  // Suppresses sessionKey bump in handleCwdChange during the initial URL restore
  const suppressCwdBumpRef = useRef(false);
  // Set when the session the URL linked to is gone: the project the sidebar
  // adopts next keeps a fresh composer instead of restoring its last session.
  const skipWorkspaceRestoreRef = useRef(false);
  // Guards the async workspace restore so a slow response from an earlier
  // switch cannot resurrect a session into a project the user already left.
  const workspaceRestoreTokenRef = useRef(0);

  const invalidateWorkspaceRestore = useCallback(() => {
    workspaceRestoreTokenRef.current += 1;
  }, []);

  // Persist every active-session transition, including new and forked sessions
  // that bypass the sidebar selection handler. Transient sessions do not yet
  // carry projectKey, so use the active project identity until hydration.
  // The workspace memory is shared by every tab; the tab memory keeps this
  // tab's own session so a reload does not follow another tab's last pick.
  // New session is a selection too: remember the composer cwd so reload stays
  // on that UI instead of resurrecting the previous chat.
  useEffect(() => {
    if (selectedSession) {
      const projectKey = selectedSession.projectKey
        ?? activeProjectKeyRef.current
        ?? workspaceKeyOf(selectedSession);
      setLastOpenSession(projectKey, selectedSession.id);
      setTabOpenSession(selectedSession.id);
      return;
    }
    if (newSessionCwd) setTabOpenNewSession(newSessionCwd);
  }, [newSessionCwd, selectedSession, activeProjectKeyRef]);

  useEffect(() => {
    const requestedCwd = initialNavigation.requestedCwd;
    if (!requestedCwd) return;

    const controller = new AbortController();
    setInitialCwdStatus("validating");
    setInitialCwdError(null);

    // Only a definite "does not exist" forgets the folder: a server that is
    // restarting or a folder it could not read keeps it for the next reload.
    let missing = false;
    void fetch("/api/cwd/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cwd: requestedCwd }),
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({})) as { cwd?: string; error?: string };
        if (!response.ok || !data.cwd) {
          missing = missingCwdFromBody(data) !== null;
          throw new Error(data.error ?? `HTTP ${response.status}`);
        }

        // The sidebar will notify us when it adopts this cwd. Avoid remounting
        // the just-created empty chat during that initial synchronization.
        suppressCwdBumpRef.current = true;
        const draftId = `initial:${requestedCwd}`;
        const draftKey = newSessionDraftKeyFor(draftId, data.cwd);
        // The draft this cwd's fresh composer had before a reload comes back.
        rekeyDraft(parkedNewSessionDraftKey(data.cwd), draftKey);
        setNewSessionDraftId(draftId);
        activeNewSessionDraftKeyRef.current = draftKey;
        setNewSessionCwd(data.cwd);
        setInitialCwdStatus("ready");
        if (!new URLSearchParams(window.location.search).get("cwd")) {
          router.replace(`?cwd=${encodeURIComponent(data.cwd)}`, { scroll: false });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        // The folder is gone: name it once, and forget it.
        if (missing) forgetRequestedCwd(requestedCwd, router);
        setInitialCwdError(errorMessage(error));
        setInitialCwdStatus("error");
      });

    return () => controller.abort();
  }, [initialNavigation, router, activeNewSessionDraftKeyRef, setInitialCwdError, setInitialCwdStatus, setNewSessionCwd, setNewSessionDraftId]);

  // Restore the workspace's last open session after switching to it. Called
  // from handleCwdChange once the outgoing context has been reset. The session
  // is looked up against the live list so a deleted or drifted session falls
  // back to the default welcome page instead of erroring.
  const restoreWorkspaceContext = useCallback((projectKey: string, cwd: string) => {
    const token = ++workspaceRestoreTokenRef.current;
    const lastOpenSessionId = getLastOpenSession(projectKey);
    if (!lastOpenSessionId) return;
    const adopt = (d: { sessions: SessionInfo[] } | null) => {
      if (token !== workspaceRestoreTokenRef.current) return; // stale switch
      const s = d?.sessions.find((x) => x.id === lastOpenSessionId);
      if (!s) {
        // The list loaded but the remembered session is gone — forget it.
        // When the list itself failed (d === null) keep the memory so a
        // later switch retries the restore.
        if (d) clearLastOpen(projectKey);
        return;
      }
      if (workspaceKeyOf(s) !== projectKey) {
        // Defensive: the remembered session drifted out of this workspace.
        clearLastOpen(projectKey);
        return;
      }
      // Keep the temporary composer's draft in its cwd, even when the
      // remembered session belongs to another worktree of this project.
      const activeDraftKey = activeNewSessionDraftKeyRef.current;
      if (activeDraftKey) {
        rekeyDraft(activeDraftKey, parkedNewSessionDraftKey(cwd));
      }
      activeNewSessionDraftKeyRef.current = null;
      // Selecting the session must remount the chat with the session
      // present: useAgentSession loads content in a mount-only effect, so
      // the null-session welcome mount from the switch would never load
      // the restored session's messages.
      setSelectedSession(s);
      setSessionKey((k) => k + 1);
      if (new URLSearchParams(window.location.search).get("session") !== s.id) {
        router.replace(`?session=${encodeURIComponent(s.id)}`, { scroll: false });
      }
    };
    // Fast path: the sidebar already delivered the catalogue — restore
    // without waiting on a fresh /api/sessions round trip.
    if (sessionCatalog.length > 0) {
      adopt({ sessions: sessionCatalog });
      return;
    }
    void fetch("/api/sessions")
      .then((r) => (r.ok ? (r.json() as Promise<{ sessions: SessionInfo[] }>) : null))
      .then(adopt)
      .catch(() => {
        // Network hiccup: keep the remembered session for a later retry.
      });
  }, [router, sessionCatalog, activeNewSessionDraftKeyRef, setSelectedSession, setSessionKey]);

  return {
    suppressCwdBumpRef, skipWorkspaceRestoreRef, invalidateWorkspaceRestore, restoreWorkspaceContext,
  };
}

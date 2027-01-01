import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import type { MessageKey } from "@pi-web-desktop/i18n/types";
import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { isHiddenRelation } from "@pi-web-desktop/contracts/session-family";
import { forgetRetiredSidebarKeys } from "@web/workspace/sidebar/sidebar-prefs";
import { countFaviconUnread, syncFaviconBadge } from "@web/platform/favicon-badge";
import { RUNNING_SESSIONS_POLL_MS, useSessionCatalog } from "@web/sessions/catalog/useSessionCatalog";
import { useDropReadMarks } from "@web/sessions/catalog/useDropReadMarks";
import {
  applyUnreadMarksStorageEvent,
  needsRead,
  parseUnreadMarks,
  serializeUnreadMarks,
  unreadIdsOf,
  UNREAD_SESSIONS_STORAGE_KEY,
} from "@web/sessions/catalog/unread-markers";
import { isPageAttended, subscribePageAttention } from "@web/platform/user-attention";
import { useScrollbarVisibility } from "@/hooks/useScrollbarVisibility";
import { useSessionUiState } from "@web/sessions/preferences/useSessionUiState";
import { checkUnlistedRunningSessions } from "@web/sessions/catalog/session-catalog-helpers";
import { errorMessage } from "@pi-web-desktop/contracts/errors";
import type { FileManagerAvailability, Props } from "./sidebar-types";
import type { useProjectPicker } from "./useProjectPicker";
import type { useSidebarPanels } from "./useSidebarPanels";
import type { useSidebarFeedback } from "./useSidebarFeedback";

// Server error codes with a translation; any other code is shown verbatim.
const FILE_MANAGER_ERROR_KEYS: Record<string, MessageKey> = {
  remote: "sidebar.openInExplorerRemoteOnly",
  "unsupported-platform": "sidebar.openInExplorerUnsupported",
};

function loadUnreadMarks(): Map<string, number> {
  if (typeof window === "undefined") return new Map();
  try {
    return parseUnreadMarks(window.localStorage.getItem(UNREAD_SESSIONS_STORAGE_KEY));
  } catch {
    return new Map();
  }
}

function saveUnreadMarks(marks: ReadonlyMap<string, number>): void {
  if (typeof window === "undefined") return;
  try {
    const value = serializeUnreadMarks(marks);
    if (value === null) window.localStorage.removeItem(UNREAD_SESSIONS_STORAGE_KEY);
    else window.localStorage.setItem(UNREAD_SESSIONS_STORAGE_KEY, value);
  } catch {
    // ignore storage quota / privacy-mode errors
  }
}

export function useSidebarCatalog({ props, projectPicker, sidebarPanels, feedback }: {
  props: Props;
  projectPicker: ReturnType<typeof useProjectPicker>;
  sidebarPanels: ReturnType<typeof useSidebarPanels>;
  feedback: ReturnType<typeof useSidebarFeedback>;
}) {
  const {
    selectedSessionId, initialSessionId, skipInitialProjectSelection, refreshKey, explorerRefreshKey,
    onBackgroundTaskDone, hiddenFinishedSessionIds, onRunningSessionIdsChange, onSessionsChange,
    desktopFilesHost,
  } = props;
  const { t, setHomeDir } = projectPicker;
  const { setExplorerKey, fileManager, setFileManager, explorerVisible } = sidebarPanels;
  const { selectedSessionIdRef } = feedback;

  // This browser's unread markers, each dated on the server's clock (apps/web/src/sessions/catalog/unread-markers.ts).
  const [unreadMarks, setUnreadMarks] = useState<Map<string, number>>(() => loadUnreadMarks());
  const previousRunningSessionIdsRef = useRef<Set<string>>(new Set());
  const checkedUnlistedAfterLoadRef = useRef(false);
  const previousActiveSessionIdsRef = useRef<Set<string>>(new Set());
  // Selected sessions whose run finished while nobody was looking at the
  // page: read as soon as someone is (subscribePageAttention below).
  const pendingReadIdsRef = useRef(new Set<string>());
  const readsInFlightRef = useRef(new Set<string>());
  const previousSuppressedCompletionSessionIdsRef = useRef<Set<string>>(new Set());

  // Pins, archive and project order: pi-web's own state, kept on the server for every window.
  const {
    state: uiState,
    loaded: uiStateLoaded,
    synced: uiStateSynced,
    error: uiStateError,
    apply: applyUiStateRequest,
    snapshot: snapshotUiState,
    noteRevision: noteUiRevision,
  } = useSessionUiState();

  // The session list and who runs (apps/web/src/sessions/catalog/useSessionCatalog.ts).
  const {
    allSessions, setAllSessions, loading, sessionDetailsLoaded, detailsSettled, error,
    runningSessionIds, awaitingInputSessionIds, subagentsActiveSessionIds,
    loadSessions, runningObservedAtRef, serverClockRef, currentSuppressedCompletionSessionIdsRef,
  } = useSessionCatalog({
    refreshKey,
    noteUiRevision,
    detailsAtOnce: !initialSessionId && !skipInitialProjectSelection,
    // Drop markers for deleted sessions and for hidden family members
    // (subagents, side chats), whose completion is intentionally silent
    // even if an older client marked them unread.
    onSessionsLoaded: (sessions) => {
      const unreadEligibleIds = new Set(
        sessions
          .filter((session) => !isHiddenRelation(session.relation))
          .map((session) => session.id),
      );
      setUnreadMarks((prev) => {
        if (prev.size === 0) return prev;
        const next = new Map([...prev].filter(([id]) => unreadEligibleIds.has(id)));
        return next.size === prev.size ? prev : next;
      });
    },
  });

  // Reads shared across browsers (#1559, apps/web/src/sessions/catalog/unread-markers.ts): the rows
  // show this browser's markers that no read covers, and a new read drops
  // the ones it covers.
  const readAt = uiState.readAt;
  const unreadSessionIds = useMemo(() => unreadIdsOf(unreadMarks, readAt), [unreadMarks, readAt]);
  useDropReadMarks(setUnreadMarks, readAt);

  // What the read triggers below read when they fire: an input, a poll's
  // answer, a selection; never a closure from an older render.
  const readContextRef = useRef({ allSessions, readAt, unreadMarks, runningSessionIds, subagentsActiveSessionIds });
  readContextRef.current = { allSessions, readAt, unreadMarks, runningSessionIds, subagentsActiveSessionIds };

  // Records on the server that someone looking at a page has seen `ids`. In
  // the background: a refused write shows no toast, and the next look tries again.
  const sendRead = useCallback((ids: readonly string[]) => {
    const inFlight = readsInFlightRef.current;
    const wanted = [...new Set(ids)].filter((id) => !inFlight.has(id));
    if (wanted.length === 0) return;
    for (const id of wanted) inFlight.add(id);
    void applyUiStateRequest({ action: "read", ids: wanted }).then((ok) => {
      for (const id of wanted) {
        inFlight.delete(id);
        if (ok) pendingReadIdsRef.current.delete(id);
      }
    });
  }, [applyUiStateRequest]);

  // A look at `id` (opening it, coming back to the page on it) is a read
  // when someone is looking, the session is not running (its end is read on
  // its own, below) and there is something new to read.
  const readIfSeen = useCallback((id: string, marked: boolean) => {
    const context = readContextRef.current;
    if (context.runningSessionIds.has(id) || context.subagentsActiveSessionIds.has(id)) return;
    if (!isPageAttended()) {
      // Opened with nobody at the page (a tab the browser restored): the
      // marker this page held goes, but the read waits for someone to look.
      if (marked) pendingReadIdsRef.current.add(id);
      return;
    }
    const session = context.allSessions.find((item) => item.id === id);
    const modifiedMs = session ? Date.parse(session.modified) : Number.NaN;
    const last = context.readAt && Object.prototype.hasOwnProperty.call(context.readAt, id) ? context.readAt[id] : undefined;
    if (needsRead({
      readAt: last,
      modifiedMs: Number.isFinite(modifiedMs) ? modifiedMs : undefined,
      marked,
      pending: pendingReadIdsRef.current.has(id),
    })) {
      sendRead([id]);
    }
  }, [sendRead]);

  // Someone is at the page again (the first input, a return after a while
  // away): the session on screen has been seen.
  useEffect(() => subscribePageAttention(() => {
    const id = selectedSessionIdRef.current;
    if (id) readIfSeen(id, false);
  }), [readIfSeen, selectedSessionIdRef]);

  // The explorer's scroll container is always mounted (empty without a cwd),
  // so the scrollbar hook stays bound to the element that is on the page.
  const headerRef = useRef<HTMLDivElement>(null);
  const explorerScrollRef = useRef<HTMLDivElement>(null);
  useScrollbarVisibility(explorerScrollRef, desktopFilesHost !== null && explorerVisible);
  // The toolbar row's search button: always there and enabled, so focus has
  // somewhere to go when there are no tabs (selectedTabButton).
  const searchButtonRef = useRef<HTMLButtonElement>(null);

  // After the first render has read the group choices: the retired key's go
  // to v2 there.
  useEffect(() => forgetRetiredSidebarKeys(), []);

  // Only the server can raise a file-manager window, and only when the browser
  // runs on that same machine. Ask it once so the button can pick the right
  // label (Explorer / Finder / generic) and disable itself when unavailable.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/open-in-explorer")
      .then((res) => res.ok ? res.json() as Promise<FileManagerAvailability> : null)
      .then((data) => { if (!cancelled && data) setFileManager(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [setFileManager]);

  /**
   * Opens a folder (`cwd`: a project's menu) or shows a file or folder
   * selected in its own (`reveal`: a file row's menu) in the OS file manager.
   * Resolves the message to show where it was asked, or null.
   */
  const openInFileManager = useCallback(async (request: { cwd: string } | { reveal: string }): Promise<string | null> => {
    try {
      const res = await fetch("/api/open-in-explorer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (res.ok) return null;
      const data = await res.json().catch(() => ({})) as { error?: string };
      const code = data.error ?? `HTTP ${res.status}`;
      return t(FILE_MANAGER_ERROR_KEYS[code] ?? code);
    } catch (error) {
      return errorMessage(error);
    }
  }, [t]);

  // Offered only where the server can raise a window for this browser (not
  // from another computer, not on a platform without one).
  const fileManagerPlatformName = fileManager?.supported ? fileManager.platform : null;
  const fileManagerLabel = t(
    fileManagerPlatformName === "darwin"
      ? "sidebar.openInFinder"
      : fileManagerPlatformName === "win32"
        ? "sidebar.openInExplorer"
        : "sidebar.openInFileManager",
  );
  const fileManagerReveal = useMemo(() => fileManagerPlatformName === null ? undefined : {
    label: t(
      fileManagerPlatformName === "darwin"
        ? "sidebar.showInFinder"
        : fileManagerPlatformName === "win32"
          ? "sidebar.showInExplorer"
          : "sidebar.showInFileManager",
    ),
    reveal: (path: string) => openInFileManager({ reveal: path }),
  }, [fileManagerPlatformName, openInFileManager, t]);

  // Persist unread markers so they survive a browser refresh before the user
  // has actually opened the completed session.
  useEffect(() => {
    saveUnreadMarks(unreadMarks);
  }, [unreadMarks]);

  // Another tab's read or mark-unread of the same session: its localStorage
  // write is the only cross-tab notice there is, and the browser fires the
  // storage event only in the tabs that did not write. Without adopting the
  // written set here, a session read in the other tab keeps its dot in this
  // one, and this tab's next local write would persist the stale marker
  // again, resurrecting it everywhere after a refresh.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => applyUnreadMarksStorageEvent(event, setUnreadMarks);
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    onRunningSessionIdsChange?.(runningSessionIds);
  }, [onRunningSessionIdsChange, runningSessionIds]);

  useEffect(() => {
    if (loading) return;
    onSessionsChange?.(allSessions);
  }, [allSessions, loading, onSessionsChange]);

  // The tab strip's favicon mirrors what the rows show (#1483): a persistent
  // badge after the completion sound fades, cleared the same way the blue dot is.
  // Sessions that finished while the tab was hidden count too (#1484): the rows
  // exclude the selected session ("already looking"), which is false while hidden.
  useEffect(() => {
    syncFaviconBadge({
      awaiting: awaitingInputSessionIds.size,
      unread: countFaviconUnread(unreadSessionIds, hiddenFinishedSessionIds),
    });
  }, [awaitingInputSessionIds, unreadSessionIds, hiddenFinishedSessionIds]);

  useEffect(() => {
    const previous = previousRunningSessionIdsRef.current;
    const completedInBackground = [...previous].filter((id) => !runningSessionIds.has(id) && id !== selectedSessionId);
    // A session is done once it neither runs nor waits for a subagent's report, which starts
    // another run there: its first run's end is not the task's (#1434). Leaving that set is the
    // completion, so a last run too short for any poll to see still counts.
    const active = new Set([...runningSessionIds, ...subagentsActiveSessionIds]);
    const finishedInBackground = [...previousActiveSessionIdsRef.current].filter((id) => !active.has(id) && id !== selectedSessionId);
    // Subagent runs and side chats finish silently: a side chat is an aside
    // the user drives, not a background task that owes a notification.
    const knownSubagentIds = new Set(
      allSessions
        .filter((session) => isHiddenRelation(session.relation))
        .map((session) => session.id),
    );
    const completedWithNotifications = finishedInBackground.filter(
      (id) => !previousSuppressedCompletionSessionIdsRef.current.has(id) && !knownSubagentIds.has(id),
    );
    const newlyRunning = [...runningSessionIds].filter((id) => !previous.has(id));

    if (completedWithNotifications.length > 0 || newlyRunning.length > 0) {
      // Dated by the last poll that saw them running, on the server's clock.
      const observedAt = runningObservedAtRef.current.before;
      const markedAt = serverClockRef.current!.toServer(observedAt ?? undefined);
      setUnreadMarks((prev) => {
        const next = new Map(prev);
        runningSessionIds.forEach((id) => next.delete(id));
        completedWithNotifications.forEach((id) => next.set(id, markedAt));
        return next;
      });
    }
    // The session on screen finished: read now if someone is looking, else
    // as soon as someone is. Not a look's read: its file may not show the
    // run's end yet, so it is written whatever readAt holds.
    if (selectedSessionId && previousActiveSessionIdsRef.current.has(selectedSessionId) && !active.has(selectedSessionId)) {
      if (isPageAttended()) sendRead([selectedSessionId]);
      else pendingReadIdsRef.current.add(selectedSessionId);
    }
    const listedSessionIds = new Set(allSessions.map((session) => session.id));
    const unlistedCheck = checkUnlistedRunningSessions({
      loading,
      checkedAfterInitialLoad: checkedUnlistedAfterLoadRef.current,
      runningSessionIds,
      newlyRunningSessionIds: newlyRunning,
      listedSessionIds,
    });
    checkedUnlistedAfterLoadRef.current = unlistedCheck.nextCheckedAfterInitialLoad;
    const hasUnlistedRunningSession = unlistedCheck.shouldReload;
    // Not forced: a run's agent_end has already invalidated the server's list,
    // and a forced rescan here, in every tab not showing that session, bumped
    // the version again and made all the others reload once more.
    if (completedInBackground.length > 0 || hasUnlistedRunningSession) {
      void loadSessions();
    }
    if (completedWithNotifications.length > 0) {
      // They finished after the poll that last saw them running started. Without one
      // (the set came from the session list), the last two polls' span stands in.
      const since = runningObservedAtRef.current.before ?? Date.now() - 2 * RUNNING_SESSIONS_POLL_MS;
      onBackgroundTaskDone?.(completedWithNotifications, since);
    }

    previousRunningSessionIdsRef.current = runningSessionIds;
    previousActiveSessionIdsRef.current = active;
    const previousSuppressed = previousSuppressedCompletionSessionIdsRef.current;
    previousSuppressedCompletionSessionIdsRef.current = new Set(
      [...active].filter(
        (id) => currentSuppressedCompletionSessionIdsRef.current.has(id) || knownSubagentIds.has(id)
          // A subagent waiting for its own subagents is no longer listed as suppressed.
          || (previousSuppressed.has(id) && !runningSessionIds.has(id)),
      ),
    );
  }, [runningSessionIds, subagentsActiveSessionIds, selectedSessionId, allSessions, loading, loadSessions, onBackgroundTaskDone, sendRead, currentSuppressedCompletionSessionIdsRef, runningObservedAtRef, serverClockRef]);

  // Opening a session reads it here, and everywhere once someone has looked.
  useEffect(() => {
    if (!selectedSessionId) return;
    const marked = readContextRef.current.unreadMarks.has(selectedSessionId);
    readIfSeen(selectedSessionId, marked);
    if (!marked) return;
    setUnreadMarks((prev) => {
      if (!prev.has(selectedSessionId)) return prev;
      const next = new Map(prev);
      next.delete(selectedSessionId);
      return next;
    });
  }, [selectedSessionId, readIfSeen]);

  // When the file browser is off screen, a refresh asked for meanwhile
  // waits for the open, which reads once. The key also drives the file viewer's
  // git refresh in AppShell (a commit changes the diff, not the file), so it is
  // deferred here, not at the source.
  const explorerKeySeenRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (explorerRefreshKey === undefined || !explorerVisible) return;
    if (explorerKeySeenRef.current === explorerRefreshKey) return;
    explorerKeySeenRef.current = explorerRefreshKey;
    setExplorerKey((k) => k + 1);
  }, [explorerRefreshKey, explorerVisible, setExplorerKey]);

  useEffect(() => {
    fetch("/api/home").then((r) => r.json()).then((d: { home?: string }) => {
      if (d.home) setHomeDir(d.home);
    }).catch(() => {});
  }, [setHomeDir]);

  return {
    applyUiStateRequest, allSessions, setAllSessions, loading, detailsSettled, uiState, uiStateLoaded,
    uiStateSynced, sessionDetailsLoaded, error, runningSessionIds, awaitingInputSessionIds, loadSessions,
    unreadSessionIds, uiStateError, searchButtonRef, unreadMarks, setUnreadMarks, snapshotUiState,
    serverClockRef, readContextRef, sendRead, openInFileManager, fileManagerPlatformName, fileManagerLabel,
    headerRef, explorerScrollRef, fileManagerReveal,
  };
}

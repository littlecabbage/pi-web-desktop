"use client";

import { APP_NAME } from "@/lib/brand";
import type { MessageKey } from "@/lib/i18n/types";
import { useState, useCallback, useRef, useEffect, useLayoutEffect, useMemo, useSyncExternalStore, type RefObject } from "react";
import { flushSync } from "react-dom";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useGlobalKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { OpenSessionContext } from "./open-session-context";
import { SessionSidebar, type SelectSessionOptions, type SessionSidebarControl } from "./SessionSidebar";
import { projectNameOf } from "@/lib/session-tree";
import { sessionRowTitle } from "./SessionTree";
import { ChatWindow } from "./ChatWindow";
import { EMPTY_CHAT_TOOLBAR_STATE, type ChatToolbarFeed } from "@/lib/chat-toolbar-feed";
import { NewSessionContextBar, type NewSessionContextControl } from "./NewSessionContextBar";
import { GetStarted } from "./GetStarted";
import { HomeEntry } from "@/features/home/HomeEntry";
import { homeCopy } from "@/features/home/copy";
import { MachineProvider } from "@/features/machines/MachineProvider";
import { MachineSidebar } from "@/features/machines/MachineSidebar";
import { HomeToolbar, ThemeSwitch } from "@/features/home/HomeBanner";
import { HomeSurface } from "@/features/home/HomeView";
import styles from "@/features/file-workspace/shell.module.css";
import { useHome, useHomeWorkspaceActions } from "@/features/home/use-home";
import { useNoModelsAvailable } from "./ModelOnboarding";
import { showsProjectPlaceholder } from "@/lib/model-onboarding";
import type { ChatScrollPosition } from "@/lib/chat-scroll-position";
import { TabBar, type Tab } from "./TabBar";
import { LongLivedUiTab } from "./LongLivedUiTab";
import { LONG_LIVED_UI_TAB_PREFIX, type LongLivedUiFeed, type LongLivedUiTab as LongLivedUiTabInfo } from "@/lib/long-lived-ui-feed";
import { movePanelTab, orderPanelTabs, panelTabAfterClosing } from "@/lib/panel-tab-order";
import { isAudioPath, isVideoPath } from "@/lib/file-types";
import { dropDeletedFileTabs, movedFilePath, openFileTab, retargetFileTabId, retargetFileTabs, saveFileViewerState, saveParkedFileViewerState, switchFileWorkspace, updateKeptFileTabIds, type ParkedFileWorkspace } from "./file-tab-state";
import { dropFileDrafts, endFileDraft, hasUnsavedFileDraft, moveFileDrafts } from "@/lib/file-drafts";
import { SettingsSectionIcon } from "./SettingsSectionIcon";
import { useRequestTitle } from "@/features/session-title-model/client";
import type { ProjectTrustFailure } from "./ProjectTrustDialog";
import { BranchNavigator, hasSessionBranches } from "./BranchNavigator";
import { AgentMiniStrip } from "./AgentMiniStrip";
import { AgentSessionPanel, sessionTitle } from "./AgentSessionPanel";
import { DebugPanelBoundary } from "./DebugPanelBoundary";
import { SessionChatPanel } from "./SessionChatPanel";
import { newTerminalTab, nextTerminalNumber, restoreTerminalTabs, terminalTabLabel, TERMINAL_TABS_KEY, type TerminalTab } from "./terminal-tab-state";
import { appendSideTab, restoreSideTabs, sideTabsKey } from "./side-tab-state";
import { useTheme } from "@/hooks/useTheme";
import { useChatAppearance } from "@/hooks/useChatAppearance";
import { useFontPreferences } from "@/hooks/useFontPreferences";
import { useI18n } from "@/hooks/useI18n";
import { useBackToClose } from "@/hooks/useBackToClose";
import { useIsMobile, useIsNarrowMobile } from "@/hooks/useIsMobile";
import { useViewportHeight } from "@/hooks/useViewportHeight";
import { useResizablePanel } from "@/hooks/useResizablePanel";
import { useAudio } from "@/hooks/useAudio";
import { noteSessionNavigation } from "@/lib/session-view-prefetch";
import { copyText } from "@/lib/clipboard";
import { getFileName, normalizeFilePathSlashes } from "@/lib/file-paths";
import { buildAtMentionText, buildAtMentionsText, buildFileLineMentionText } from "@/lib/file-fuzzy";
import {
  claimExtensionAttentionNotification,
  shouldShowBrowserNotification,
  showBrowserNotification,
} from "@/lib/browser-notifications";
import { removePushSubscription, setupPushSubscription } from "@/lib/push-client";
import { notificationAllowed, type NotificationKind } from "@/lib/notification-preferences";
import { sessionNotificationTitle } from "@/lib/session-fork-name";
import { getNotificationPreferences, useNotificationPreferences } from "@/hooks/useNotificationPreferences";
import { startPageVisibilityTracking } from "@/lib/page-debug";
import type { DebugClientSession } from "@/lib/debug-types";
import { getInitialNavigation, linkedSessionId, withTabOpen } from "@/lib/initial-navigation";
import { SIDEBAR_SETTLE_MS, sidebarOpenAtBreakpoint, sidebarSearchQuery, toggleSidebarOpen } from "@/lib/sidebar-open";
import { forgetRequestedCwd } from "@/lib/forget-requested-cwd";
import { clearTabOpenSession, getTabOpen, setTabOpenNewSession, setTabOpenSession } from "@/lib/tab-session";
import { mergeCatalogRow } from "./session-catalog-helpers";
import { clearDraft, getDraft, newSessionDraftKeyFor, parkedNewSessionDraftKey, rekeyDraft } from "@/lib/draft-store";
import {
  contextForCwd,
  type NewSessionContext,
  type NewSessionMove,
  type NewSessionOptions,
  type NewSessionTarget,
  type ProjectChoice,
} from "@/lib/new-session-context";
import {
  clearLastOpen,
  getLastOpenSession,
  setLastOpenSession,
  workspaceKeyOf,
} from "@/lib/workspace-memory";
import {
  SPLIT_PANEL_MIN_WIDTH,
  getRightPanelMaxWidth,
  getSidebarMaxWidth,
  RIGHT_PANEL_MAX_WIDTH,
  RIGHT_PANEL_MIN_WIDTH,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
} from "@/lib/panel-layout";
import type { BlockingExtensionUiRequest, SessionInfo } from "@/lib/types";
import type { McpErrorResponse, ProjectTrustStatus } from "@/lib/api-types";
import type { ChatInputHandle } from "./ChatInput";
import type { AgentEndInfo, NewSessionChoices } from "@/hooks/useAgentSession";
import { formatActiveDuration, formatCompactCount, formatCostShort } from "@/lib/session-stats-format";
import type { FileViewerState } from "@/lib/file-viewer-state";
import type { FileLinkTarget } from "@/lib/file-links";
import { PRESET_READ_ONLY } from "@/lib/tool-presets";
import { createSideChat, deleteFamilyMember } from "@/lib/side-chat-client";
import { sideChatHit } from "@/lib/session-search-hit";
import { getAgentStripMembers, getAgentsBadge, getSessionFamily, isHiddenRelation, sideChatTitle } from "@/lib/session-family";
import { getLastSettingsSection, type ModelsSettingsTarget, type SettingsSection } from "@/lib/settings-navigation";
import { focusIfLost } from "@/lib/stacked-dialog";
import { closesOnOutsidePress, createTopPanelEscapeListener, isPressOutside, type TopPanel } from "@/lib/top-panel-dismiss";
import { loadAgentStripLocked, saveAgentStripLocked } from "@/lib/agent-strip-lock";
import { claimDoneChime } from "@/lib/done-chime";
import { loadPagePart } from "@/lib/page-part";
import { readJsonOrThrow } from "@/lib/fetch-json";
import { errorMessage } from "@/lib/errors";
import { missingCwdFromBody } from "@/lib/missing-cwd";

// Lazy-load default-closed heavy panels (xterm, FileViewer, Settings, Debug, etc.)
// so the initial `/` route avoids parsing and shipping their bundles until opened.
const FileViewer = dynamic(() => loadPagePart(() => import("./FileViewer").then((mod) => mod.FileViewer)), { ssr: false });
const SettingsPanel = dynamic(() => loadPagePart(() => import("./SettingsPanel").then((mod) => mod.SettingsPanel)), { ssr: false });
const ProjectTrustDialog = dynamic(() => loadPagePart(() => import("./ProjectTrustDialog").then((mod) => mod.ProjectTrustDialog)), { ssr: false });
const SystemPromptPanel = dynamic(() => loadPagePart(() => import("./SystemPromptPanel").then((mod) => mod.SystemPromptPanel)), { ssr: false });
const ToolDefinitionsPanel = dynamic(() => loadPagePart(() => import("./ToolDefinitionsPanel").then((mod) => mod.ToolDefinitionsPanel)), { ssr: false });
const DebugPanel = dynamic(() => loadPagePart(() => import("./DebugPanel").then((mod) => mod.DebugPanel)), { ssr: false });
const TerminalPanel = dynamic(() => loadPagePart(() => import("./TerminalPanel").then((mod) => mod.TerminalPanel)), { ssr: false });

type SessionCopyField = "file" | "id" | "projectDir" | "gitBranch" | "gitWorktree";
type AutoNameStatus =
  | { kind: "idle" }
  | { kind: "naming" }
  | { kind: "success" }
  | { kind: "error"; message: string };

// app/globals.css: 36px, 44px on a phone or touch screen.
const TOP_BAR_ICON_BUTTON_SIZE = "var(--top-bar-height)";
const AGENT_PANEL_WIDTH = 420;
// pi's built-in tools that never change a file; any other tool may (#1144).
const READ_ONLY_TOOL_NAMES = new Set(PRESET_READ_ONLY);
const TOOL_END_REFRESH_MS = 1000;

/** Panel tab id of the last sub-agent tab, or null when there is none. */
const NO_LONG_LIVED_UI_TABS: readonly LongLivedUiTabInfo[] = [];
const noLongLivedUiTabs = () => NO_LONG_LIVED_UI_TABS;
const subscribeNowhere = () => () => {};

/** No toolbar feed to watch (no chat shown, or another session's): its state is the empty one. */
const subscribeToNothing = () => () => {};

export function AppShell() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [initialNavigation, setInitialNavigation] = useState(() => getInitialNavigation(searchParams));
  const home = useHome();
  const closeHome = home.close;
  // Keep the system-theme subscription mounted for the lifetime of the app.
  useTheme();
  // Restore UI/chat sizes and fonts even when Settings and the chat composer have not been opened.
  useChatAppearance();
  useFontPreferences();
  const { locale, t: translate } = useI18n();
  const isMobile = useIsMobile();
  const isNarrowMobile = useIsNarrowMobile();
  useViewportHeight();

  // Once the user has granted notification permission, register a Web Push
  // subscription so the server can notify backgrounded PWAs (notably iOS,
  // which suspends page JS and never receives the SSE completion event). The
  // notification switches (Settings › General, any tab) re-send it with the
  // kinds they want, and the master switch off removes it (#2165).
  const notificationPreferences = useNotificationPreferences();
  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    // The stored switches, not the render's: after server rendering the first
    // render has all of them on, and a page with the master off must not
    // subscribe for that moment.
    const preferences = getNotificationPreferences();
    if (!preferences.enabled) {
      void removePushSubscription();
      return;
    }
    if (Notification.permission !== "granted") return;
    void setupPushSubscription(locale, preferences);
  }, [locale, notificationPreferences]);
  // Audio ownership lives here (not in ChatWindow) so the completion tone can
  // also fire for tasks finishing in a non-active workspace whose ChatWindow
  // is not mounted. ChatWindow receives the audio callbacks as props.
  const { soundEnabled, onSoundToggle, playDoneSound, unlockAudio, holdAudio, soundEnabledRef } = useAudio();
  const [quoteSelectionEnabled, setQuoteSelectionEnabled] = useState(false);
  useEffect(() => {
    try {
      setQuoteSelectionEnabled(localStorage.getItem("pi-quote-selection-enabled") === "true");
    } catch {
      // Browser storage is best-effort.
    }
  }, []);
  const handleQuoteSelectionChange = useCallback((enabled: boolean) => {
    setQuoteSelectionEnabled(enabled);
    try {
      localStorage.setItem("pi-quote-selection-enabled", String(enabled));
    } catch {
      // Keep the current page usable when storage is unavailable.
    }
  }, []);
  const notifiedAttentionRequestIdsRef = useRef(new Set<string>());
  // Sessions that finished while the tab was out of sight (#1484): the browser
  // Notification fires for the selected session, which the sidebar's unread
  // markers exclude ("already looking" — false while hidden). The favicon keeps
  // their badge until the tab is opened again; never persisted, never dotted.
  const [hiddenFinishedSessionIds, setHiddenFinishedSessionIds] = useState<Set<string>>(new Set());
  // The page showing that session, or another page's sidebar, may have chimed
  // for the same completion already (#1688).
  const handleBackgroundTaskDone = useCallback((sessionIds: string[], since: number) => {
    if (soundEnabledRef.current && claimDoneChime(sessionIds, since)) playDoneSound();
  }, [playDoneSound, soundEnabledRef]);
  const [selectedSession, setSelectedSession] = useState<SessionInfo | null>(null);
  // Latest selection readable from async callbacks whose captured state is
  // stale (e.g. a delete that completes after the user navigated away).
  const selectedSessionRef = useRef(selectedSession);
  selectedSessionRef.current = selectedSession;
  const [sessionCatalog, setSessionCatalog] = useState<SessionInfo[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const handleSessionsChange = useCallback((sessions: SessionInfo[]) => {
    setSessionCatalog(sessions);
    setCatalogLoaded(true);
    // The sidebar hydrates metadata after the selected session has already
    // mounted. Merge that update into the active session without changing the
    // ChatWindow key or restarting its history load.
    setSelectedSession((current) => {
      if (!current) return current;
      const refreshed = sessions.find((session) => session.id === current.id);
      return refreshed ? mergeCatalogRow(current, refreshed) : current;
    });
  }, []);
  const sessionsWithSelection = useMemo(() => {
    if (!selectedSession) return sessionCatalog;
    return [
      ...sessionCatalog.filter((session) => session.id !== selectedSession.id),
      selectedSession,
    ];
  }, [selectedSession, sessionCatalog]);
  const activeSessionFamily = useMemo(
    () => getSessionFamily(sessionsWithSelection, selectedSession?.id),
    [selectedSession?.id, sessionsWithSelection],
  );
  const [runningSessionIds, setRunningSessionIds] = useState<Set<string>>(() => new Set());
  const handleRunningSessionIdsChange = useCallback((ids: Set<string>) => {
    setRunningSessionIds((previous) => {
      if (previous.size === ids.size && [...ids].every((id) => previous.has(id))) return previous;
      return ids;
    });
  }, []);
  const agentsBadge = activeSessionFamily ? getAgentsBadge(activeSessionFamily.subagents, runningSessionIds) : null;
  const agentsButtonLabel = agentsBadge?.running
    ? translate("agentSwitcher.titleRunning", { count: agentsBadge.count })
    : translate("agentSwitcher.title");
  // A subagent or side chat in the main chat gets the Agents strip under the toolbar (#1658).
  // It shows whenever the full switcher is closed, so the Agents button swaps the two there.
  // On the main agent only while this browser has it locked (the strip's own padlock);
  // otherwise the button opens and closes the switcher there as before.
  const [agentStripLocked, setAgentStripLocked] = useState(loadAgentStripLocked);
  const agentStripMembers = useMemo(
    () => getAgentStripMembers(activeSessionFamily, selectedSession?.id, agentStripLocked),
    [activeSessionFamily, selectedSession?.id, agentStripLocked],
  );
  // The Agents button on screen (one of its places at a time): focus goes back to it when the
  // switcher closes on a pick or the strip leaves under the keyboard.
  const agentsButtonRef = useRef<HTMLButtonElement | null>(null);
  const handleToggleAgentStripLock = useCallback(() => {
    const next = !agentStripLocked;
    setAgentStripLocked(next);
    saveAgentStripLocked(next);
    // Unlocked on the main agent, the strip and its padlock leave the page.
    if (!next) requestAnimationFrame(() => focusIfLost(document, agentsButtonRef.current));
  }, [agentStripLocked]);
  // The temporary id distinguishes consecutive fresh composers in one cwd.
  const [newSessionCwd, setNewSessionCwd] = useState<string | null>(null);
  const [newSessionDraftId, setNewSessionDraftId] = useState("initial");
  const activeNewSessionDraftKeyRef = useRef<string | null>(null);
  // The bar above a fresh composer (NewSessionContextBar): the sidebar reports
  // what it shows and carries out its moves, which remount the composer. Its
  // model and reasoning picks, as it last reported them, go along with the
  // draft to the composer that replaces it, which takes them once.
  const sidebarControlRef = useRef<SessionSidebarControl | null>(null);
  const [sidebarNewSessionContext, setSidebarNewSessionContext] = useState<NewSessionContext | null>(null);
  // The bar's last move until the sidebar reports that cwd (a commit later),
  // so the bar of the new composer shows the target's project, and a worktree
  // it just created, from its first frame.
  const newSessionMoveRef = useRef<NewSessionMove | null>(null);
  const handleSidebarNewSessionContext = useCallback((context: NewSessionContext | null) => {
    if (context && context.cwd === newSessionMoveRef.current?.cwd) newSessionMoveRef.current = null;
    setSidebarNewSessionContext(context);
  }, []);
  const newSessionBarFocusRef = useRef<NewSessionContextControl | null>(null);
  const newSessionChoicesRef = useRef<NewSessionChoices | null>(null);
  const [carriedNewSessionChoices, setCarriedNewSessionChoices] = useState<NewSessionChoices | null>(null);
  const handleNewSessionChoicesChange = useCallback((choices: NewSessionChoices) => {
    newSessionChoicesRef.current = choices;
    setCarriedNewSessionChoices(null);
  }, []);
  const [initialCwdStatus, setInitialCwdStatus] = useState<"idle" | "validating" | "ready" | "error">(
    () => initialNavigation.requestedCwd ? "validating" : "idle",
  );
  const [initialCwdError, setInitialCwdError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [sessionKey, setSessionKey] = useState(0);
  const sessionScrollPositionsRef = useRef(new Map<string, ChatScrollPosition>());
  const handleSessionScrollPositionChange = useCallback((sessionId: string, position: ChatScrollPosition) => {
    sessionScrollPositionsRef.current.set(sessionId, position);
  }, []);
  const [searchTarget, setSearchTarget] = useState<{ sessionId: string; entryId: string; blockIndex?: number } | null>(null);
  const handleSearchTargetHandled = useCallback((target: { sessionId: string; entryId: string }) => {
    setSearchTarget((current) => current === target ? null : current);
  }, []);
  const [explorerRefreshKey, setExplorerRefreshKey] = useState(0);
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null);
  const [settingsModelsTarget, setSettingsModelsTarget] = useState<ModelsSettingsTarget | null>(null);
  // The plain Settings button opens a phone's Settings on its list of sections; shortcuts open theirs.
  const [settingsOpenAtHome, setSettingsOpenAtHome] = useState(false);
  const [modelsRefreshKey, setModelsRefreshKey] = useState(0);
  const [projectTrust, setProjectTrust] = useState<ProjectTrustStatus | null>(null);
  const [projectTrustDialogOpen, setProjectTrustDialogOpen] = useState(false);
  const [projectTrustBusy, setProjectTrustBusy] = useState(false);
  const [projectTrustError, setProjectTrustError] = useState<ProjectTrustFailure | null>(null);
  // Right from the first render, which is the browser's own (the page waits for
  // its language, app/page.tsx), so the width is known: a phone's drawer starts
  // closed. An effect that closed it would come late: what a mount effect sets
  // has React's idle priority here, and the chat can show first.
  const [sidebarOpen, setSidebarOpen] = useState(() => sidebarOpenAtBreakpoint(isMobile, !initialNavigation.sidebarCollapsed));
  const [homeSidebarOpen, setHomeSidebarOpen] = useState(false);
  const homeSearchRef = useRef<(() => void) | null>(null);
  const homeCollapsedSidebar = home.open && !isMobile && !homeSidebarOpen;
  const showSessions = sidebarOpen && !homeCollapsedSidebar;
  const sidebarPanelOpen = sidebarOpen && !homeCollapsedSidebar;
  const desktopSidebarOpenRef = useRef(!initialNavigation.sidebarCollapsed);
  // True once a closing sidebar has finished its slide: CSS stops rendering the
  // panel's contents from then on (`sidebar-settled`), which takes the tree, the
  // file explorer and the toolbar out of style, layout and paint. It is state, so
  // it must be cleared before the panel is drawn again — in the same commit, or
  // the reopening frame shows an empty panel.
  const [sidebarSettled, setSidebarSettled] = useState(false);
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  // Mobile keeps its full-screen tab strip. On desktop the explorer, document
  // and shell can all be visible independently of the auxiliary chat panel.
  const [filesHost, setFilesHost] = useState<HTMLDivElement | null>(null);
  const [filesOpen, setFilesOpen] = useState(() => typeof window !== "undefined" && window.innerWidth >= SPLIT_PANEL_MIN_WIDTH);
  const [workspaceFileId, setWorkspaceFileId] = useState<string | null>(null);
  const followSession = false;
  const [sessionSplit, setSessionSplit] = useState(false);
  useEffect(() => {
    try {
      setSessionSplit(localStorage.getItem("pi-web:session-split") === "true");
    } catch {
      // Browser storage is best-effort.
    }
  }, []);
  const [dockRight, setDockRight] = useState(false);
  const [dockId, setDockId] = useState<string | null>(null);
  const dockVisible = !isMobile && !home.open && dockId !== null;
  const rightDockVisible = dockVisible && dockRight && !rightPanelOpen;
  const filesVisible = !isMobile && !home.open && filesOpen && !rightPanelOpen && !rightDockVisible;
  const panelVisible = rightPanelOpen || filesVisible;
  const [rightPanelExpanded, setRightPanelExpanded] = useState(false);
  const rightPanelFullWidth = rightPanelOpen && rightPanelExpanded && !isMobile;
  useEffect(() => {
    if (!rightPanelOpen || isMobile) setRightPanelExpanded(false);
  }, [rightPanelOpen, isMobile]);
  const [mobileToolbarMoreOpen, setMobileToolbarMoreOpen] = useState(false);
  const [mobileMinimapOpen, setMobileMinimapOpen] = useState(false);
  const moreControlsLabel = mobileToolbarMoreOpen ? translate("chat.close") : translate("chat.moreControls");
  const defaultSidebarWidth = SIDEBAR_DEFAULT_WIDTH;
  const sidebarWidthRef = useRef(defaultSidebarWidth);
  // The sidebar reads its saved width before the explorer reads its own.
  // Only reserve the minimum here so a fresh tab never shrinks a saved layout.
  const rightPanelWidthRef = useRef(RIGHT_PANEL_MIN_WIDTH);

  const getResponsiveSidebarMaxWidth = useCallback(
    () => typeof window === "undefined"
      ? SIDEBAR_MAX_WIDTH
      : getSidebarMaxWidth({
        viewportWidth: window.innerWidth,
        rightPanelOpen: panelVisible,
        rightPanelWidth: rightPanelWidthRef.current,
      }),
    [panelVisible],
  );
  const getResponsiveRightPanelMaxWidth = useCallback(
    () => typeof window === "undefined"
      ? RIGHT_PANEL_MAX_WIDTH
      : getRightPanelMaxWidth({
        viewportWidth: window.innerWidth,
        sidebarOpen,
        sidebarWidth: sidebarWidthRef.current,
      }),
    [sidebarOpen],
  );
  const sidebarResizer = useResizablePanel({
    ariaLabel: translate("layout.resizeSidebar"),
    cssVariable: "--sidebar-width",
    defaultWidth: defaultSidebarWidth,
    getMaxWidth: getResponsiveSidebarMaxWidth,
    growthDirection: "right",
    maxWidth: SIDEBAR_MAX_WIDTH,
    minWidth: SIDEBAR_MIN_WIDTH,
    storageKey: "pi-sidebar-width",
    widthRef: sidebarWidthRef,
  });
  const rightPanelResizer = useResizablePanel({
    ariaLabel: translate("layout.resizeFilePanel"),
    cssVariable: "--right-panel-width",
    defaultWidth: 320,
    getMaxWidth: getResponsiveRightPanelMaxWidth,
    growthDirection: "left",
    maxWidth: RIGHT_PANEL_MAX_WIDTH,
    minWidth: RIGHT_PANEL_MIN_WIDTH,
    storageKey: "pi-right-panel-width",
    widthRef: rightPanelWidthRef,
  });
  const reclampSidebarWidth = sidebarResizer.reclampWidth;
  const reclampRightPanelWidth = rightPanelResizer.reclampWidth;
  // Crossing the breakpoint: on mobile the sidebar is an overlay drawer, closed
  // so the chat is visible; a desktop gets its own choice back. Mobile drawer
  // actions must not change that remembered desktop preference.
  useEffect(() => {
    setSidebarOpen(sidebarOpenAtBreakpoint(isMobile, desktopSidebarOpenRef.current));
  }, [isMobile]);
  // A closing sidebar keeps drawing until its slide is over (200 ms on a desktop,
  // 250 ms on a phone), then CSS stops rendering its contents — the tree, the file
  // explorer and the toolbar leave style, layout and paint until it is opened
  // again, while their state and scroll positions stay. Cleared in a layout effect
  // so the reopening commit already paints the panel.
  useLayoutEffect(() => {
    if (sidebarOpen) setSidebarSettled(false);
  }, [sidebarOpen]);
  useEffect(() => {
    if (sidebarOpen) return;
    const timer = setTimeout(() => setSidebarSettled(true), SIDEBAR_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [sidebarOpen]);
  // The address carries this tab's choice (`?sidebar=collapsed`), which is what a
  // reload reads (`getInitialNavigation()`): one tab's toggle never reaches
  // another's, and nothing has to be restored after the first paint. Keyed on the
  // query too — a session pick rebuilds it and would otherwise drop the parameter —
  // and the desktop only: a phone's drawer closes on every pick, and that is not a
  // choice to write into its address.
  useEffect(() => {
    if (isMobile) return;
    const query = sidebarSearchQuery(searchParams.toString(), sidebarOpen);
    if (query === null) return;
    const pathname = typeof window !== "undefined" ? window.location.pathname : "/";
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [isMobile, router, searchParams, sidebarOpen]);
  useEffect(() => {
    if (!panelVisible) return;
    reclampSidebarWidth();
    reclampRightPanelWidth();
  }, [reclampRightPanelWidth, reclampSidebarWidth, panelVisible]);
  const chatInputRef = useRef<ChatInputHandle | null>(null);
  // `/side <prompt>`: the text that seeds the side chat's composer, until its panel consumes it.
  const [sideChatPrompts, setSideChatPrompts] = useState<Record<string, string>>({});
  const topBarRef = useRef<HTMLDivElement>(null);
  const bottomBarRef = useRef<HTMLDivElement>(null);
  const agentStripRef = useRef<HTMLDivElement>(null);
  const mobileToolbarRef = useRef<HTMLDivElement>(null);
  // The main chat's side of the toolbar (lib/chat-toolbar-feed.ts): branches, system prompt and
  // tools, session stats and context usage, and the chat's actions. Read only while it belongs
  // to the chat now shown: a session switch (a new sessionKey) shows an empty toolbar in the same
  // render, before the old chat's unmount withdraws its feed and the new one hands in its own.
  const [toolbarFeedEntry, setToolbarFeedEntry] = useState<{ sessionKey: number; feed: ChatToolbarFeed } | null>(null);
  const sessionKeyRef = useRef(sessionKey);
  sessionKeyRef.current = sessionKey;
  const handleToolbarFeed = useCallback((feed: ChatToolbarFeed | null) => {
    setToolbarFeedEntry(feed ? { sessionKey: sessionKeyRef.current, feed } : null);
  }, []);
  const toolbarFeed = toolbarFeedEntry?.sessionKey === sessionKey ? toolbarFeedEntry.feed : null;
  const toolbarFeedRef = useRef(toolbarFeed);
  toolbarFeedRef.current = toolbarFeed;
  const {
    branchTree, branchActiveLeafId, branchLabels, branchSwitchLocked,
    systemPrompt, systemTools, systemInfoLoading,
    sessionStats, contextUsage, hasTurns,
  } = useSyncExternalStore(
    toolbarFeed?.subscribe ?? subscribeToNothing,
    () => toolbarFeed?.getState() ?? EMPTY_CHAT_TOOLBAR_STATE,
    () => EMPTY_CHAT_TOOLBAR_STATE,
  );
  const sessionHasBranches = hasSessionBranches(branchTree);

  const handleBranchLeafChange = useCallback((leafId: string | null) => {
    toolbarFeedRef.current?.changeLeaf(leafId);
  }, []);

  const systemBtnRef = useRef<HTMLButtonElement>(null);

  // The debug panel's reader of the chat's own state, read only by the open panel (DebugPanel),
  // never on AppShell's renders.
  const debugSnapshotReaderRef = useMemo<RefObject<(() => DebugClientSession) | null>>(() => ({
    get current() { return toolbarFeedRef.current?.debugSnapshotReader ?? null; },
  }), []);
  // The panel reports the page's visibility history from the first mount on, opened or not.
  useEffect(() => {
    startPageVisibilityTracking();
  }, []);

  const [autoNameStatus, setAutoNameStatus] = useState<AutoNameStatus>({ kind: "idle" });
  const autoNameTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeSessionIdRef = useRef<string | null>(selectedSession?.id ?? null);
  activeSessionIdRef.current = selectedSession?.id ?? null;
  const [copiedSessionField, setCopiedSessionField] = useState<SessionCopyField | null>(null);
  const sessionCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleCopySessionField = useCallback((field: SessionCopyField, value: string) => {
    // A refused copy is silent: no "Copied", and the rejection is handled
    // so it never surfaces as an unhandled one (lib/clipboard.ts).
    void copyText(value).then(() => {
      if (sessionCopyTimerRef.current) clearTimeout(sessionCopyTimerRef.current);
      setCopiedSessionField(field);
      sessionCopyTimerRef.current = setTimeout(() => setCopiedSessionField(null), 1400);
    }, () => {});
  }, []);

  useEffect(() => {
    return () => {
      if (sessionCopyTimerRef.current) clearTimeout(sessionCopyTimerRef.current);
      if (autoNameTimerRef.current) clearTimeout(autoNameTimerRef.current);
    };
  }, []);

  // Single active panel — only one dropdown open at a time
  const [activeTopPanel, setActiveTopPanel] = useState<TopPanel | null>(null);
  const [topPanelPos, setTopPanelPos] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number } | null>(null);

  useEffect(() => {
    if (!sessionHasBranches) {
      setActiveTopPanel((panel) => panel === "branches" ? null : panel);
    }
  }, [sessionHasBranches]);

  useEffect(() => {
    if (!activeSessionFamily) {
      setActiveTopPanel((panel) => panel === "agents" ? null : panel);
    }
  }, [activeSessionFamily]);

  useEffect(() => {
    if (rightPanelFullWidth) setActiveTopPanel(null);
  }, [rightPanelFullWidth]);

  // The full-screen minimap and the other phone panels never stack.
  useEffect(() => {
    if (sidebarOpen || rightPanelOpen || activeTopPanel || mobileToolbarMoreOpen) {
      setMobileMinimapOpen(false);
    }
  }, [sidebarOpen, rightPanelOpen, activeTopPanel, mobileToolbarMoreOpen]);

  const toggleTopPanel = useCallback((
    panel: TopPanel,
    keepMobileToolbarOpen = false,
  ) => {
    if (isMobile) setSidebarOpen(false);
    setActiveTopPanel((cur) => cur === panel ? null : panel);
    if (isMobile && isNarrowMobile && keepMobileToolbarOpen) setMobileToolbarMoreOpen(true);
  }, [isMobile, isNarrowMobile]);

  // The open panel closes on a press outside the top bar (Debug excepted) and on an Escape nothing
  // nearer took, never another panel that took its place. The Escape listener is on `document`, so it
  // runs after whatever is nearer and before the window's Stop shortcut, which a handled Escape skips.
  // Focus inside the panel leaves the page with it: once the panel is gone (the next frame), its
  // button gets it back, unless the user moved it meanwhile (focusIfLost).
  useEffect(() => {
    if (!activeTopPanel) return;
    const close = () => setActiveTopPanel((panel) => panel === activeTopPanel ? null : panel);
    const handleKeyDown = createTopPanelEscapeListener(document, () => topBarRef.current, (restoreFocus) => {
      close();
      if (!restoreFocus) return;
      requestAnimationFrame(() => focusIfLost(
        document,
        bottomBarRef.current?.querySelector<HTMLElement>(`[data-top-panel-button="${activeTopPanel}"]`)
          ?? document.querySelector<HTMLElement>(`[data-top-panel-button="${activeTopPanel}"]`)
          ?? topBarRef.current?.querySelector<HTMLElement>(`[data-top-panel-button="${activeTopPanel}"]`)
          ?? null,
      ));
    });
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[data-top-panel-button="session"]')) return;
      if (isPressOutside(event, topBarRef.current) && isPressOutside(event, bottomBarRef.current)) close();
    };
    const outsidePress = closesOnOutsidePress(activeTopPanel);
    document.addEventListener("keydown", handleKeyDown);
    if (outsidePress) document.addEventListener("pointerdown", handlePointerDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (outsidePress) document.removeEventListener("pointerdown", handlePointerDown, true);
    };
  }, [activeTopPanel]);

  const handleSystemInfoToggle = useCallback((
    panel: "system" | "tools",
    keepMobileToolbarOpen = false,
  ) => {
    const opening = activeTopPanel !== panel;
    toggleTopPanel(panel, keepMobileToolbarOpen);
    if (!opening) return;
    toolbarFeedRef.current?.loadSystemInfo();
  }, [activeTopPanel, toggleTopPanel]);

  const openSessionStatsPanel = useCallback(() => {
    if (isMobile) setSidebarOpen(false);
    setMobileToolbarMoreOpen(false);
    setActiveTopPanel("session");
  }, [isMobile]);

  // The composer opens Settings too: a bare /mcp opens Settings › MCP (useAgentSession), and the
  // empty new-session page a provider's pane in Settings › Models.
  const openSettingsSection = useCallback((section: SettingsSection, modelsTarget?: ModelsSettingsTarget) => {
    if (isMobile) setMobileMinimapOpen(false);
    setSettingsOpenAtHome(false);
    setSettingsModelsTarget(section === "models" ? modelsTarget ?? null : null);
    setSettingsSection(section);
  }, [isMobile]);

  const handleSidebarToggle = useCallback(() => {
    if (isMobile) {
      setActiveTopPanel(null);
      setMobileToolbarMoreOpen(false);
    }
    setSidebarOpen((open) => {
      const next = toggleSidebarOpen({ open, desktopOpen: desktopSidebarOpenRef.current }, isMobile);
      desktopSidebarOpenRef.current = next.desktopOpen;
      return next.open;
    });
  }, [isMobile]);

  const handleMobileToolbarMoreToggle = useCallback(() => {
    setSidebarOpen(false);
    setActiveTopPanel(null);
    setMobileToolbarMoreOpen((open) => !open);
  }, []);

  // On a phone the drawer and the right panel cover the page. Settings, over
  // them, has its own Back.
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  const closeRightPanel = useCallback(() => {
    if (filesVisible) setFilesOpen(false);
    else setRightPanelOpen(false);
  }, [filesVisible]);
  const openDesktopFiles = useCallback(() => {
    closeHome();
    if (dockRight) setDockId(null);
    setRightPanelOpen(false);
    setFilesOpen(true);
  }, [closeHome, dockRight]);
  useBackToClose(isMobile && sidebarOpen && !settingsSection, closeSidebar);
  useBackToClose(isMobile && rightPanelOpen && !settingsSection, closeRightPanel);

  const handleRightPanelToggle = useCallback(() => {
    if (isMobile) {
      setSidebarOpen(false);
      setActiveTopPanel(null);
      setMobileToolbarMoreOpen(false);
      setRightPanelOpen((open) => !open);
    } else if (panelVisible) {
      closeRightPanel();
    } else {
      openDesktopFiles();
    }
  }, [isMobile, panelVisible, closeRightPanel, openDesktopFiles]);

  const handleRightPanelExpandToggle = useCallback(() => {
    setActiveTopPanel(null);
    setRightPanelExpanded((expanded) => !expanded);
  }, []);

  const closeMobileMinimap = useCallback(() => {
    setMobileMinimapOpen(false);
  }, []);

  const handleMinimapToggle = useCallback(() => {
    setMobileMinimapOpen((open) => !open);
    setMobileToolbarMoreOpen(false);
    setActiveTopPanel(null);
    if (isMobile) setSidebarOpen(false);
  }, [isMobile]);

  useEffect(() => {
    if (!mobileToolbarMoreOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const toolbar = mobileToolbarRef.current;
      if (toolbar && event.composedPath().includes(toolbar)) return;
      setMobileToolbarMoreOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setMobileToolbarMoreOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [mobileToolbarMoreOpen]);

  useEffect(() => {
    setMobileToolbarMoreOpen(false);
    setMobileMinimapOpen(false);
  }, [isMobile, isNarrowMobile, selectedSession?.id, newSessionDraftId]);

  useEffect(() => {
    if (!activeTopPanel || !topBarRef.current) return;
    const anchorEl = !isMobile && bottomBarRef.current ? bottomBarRef.current : topBarRef.current;
    const openUp = !isMobile && Boolean(bottomBarRef.current);
    const update = () => {
      const rect = anchorEl.getBoundingClientRect();
      if (openUp) {
        setTopPanelPos({
          bottom: window.innerHeight - rect.top,
          left: rect.left,
          width: activeTopPanel === "agents" ? Math.min(AGENT_PANEL_WIDTH, rect.width) : rect.width,
          maxHeight: Math.max(120, rect.top - 16),
        });
        return;
      }
      if (activeTopPanel === "agents") {
        setTopPanelPos({
          // The switcher takes the place of the strip, which keeps its room under it.
          top: agentStripRef.current?.getBoundingClientRect().top ?? rect.bottom,
          left: rect.left,
          width: Math.min(AGENT_PANEL_WIDTH, rect.width),
          maxHeight: Math.max(120, window.innerHeight - (agentStripRef.current?.getBoundingClientRect().top ?? rect.bottom)),
        });
        return;
      }
      setTopPanelPos({
        top: rect.bottom,
        left: rect.left,
        width: rect.width,
        maxHeight: Math.max(120, window.innerHeight - rect.bottom),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(anchorEl);
    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [activeTopPanel, isMobile, home.open]);

  // Keep up to MAX_KEPT_FILE_TABS file viewers mounted (hidden when inactive)
  // for instant switching; an evicted tab remounts from its viewerState.
  // Audio and video unmount when left, as before: a hidden player would keep
  // playing with no control in sight.
  const [fileTabs, setFileTabs] = useState<Tab[]>([]);
  const [activeFileTabId, setActiveFileTabId] = useState<string | null>(null);
  const viewerId = isMobile ? activeFileTabId : workspaceFileId;
  const [keptFileTabIds, setKeptFileTabIds] = useState<string[]>([]);
  const effectiveKeptFileTabIds = useMemo(
    () => updateKeptFileTabIds(
      keptFileTabIds,
      fileTabs.filter((tab) => tab.id === viewerId
        || !tab.filePath
        || (!isAudioPath(tab.filePath) && !isVideoPath(tab.filePath))),
      viewerId,
    ),
    [viewerId, fileTabs, keptFileTabIds],
  );
  useEffect(() => {
    if (effectiveKeptFileTabIds !== keptFileTabIds) {
      setKeptFileTabIds(effectiveKeptFileTabIds);
    }
  }, [effectiveKeptFileTabIds, keptFileTabIds]);
  const mountedFileTabs = useMemo(() => {
    const keptSet = new Set(effectiveKeptFileTabIds);
    // Render in stable `fileTabs` order so toggling tabs never reorders DOM
    // nodes (which would reload embedded HTML/PDF iframes).
    return fileTabs.filter((tab) => Boolean(tab.filePath) && keptSet.has(tab.id));
  }, [effectiveKeptFileTabIds, fileTabs]);
  const fileWorkspaceStatesRef = useRef(new Map<string, ParkedFileWorkspace>());
  // Bumped on every workspace switch. The active viewer reports its state as
  // it unmounts, tagged with the generation it rendered in, so the report of a
  // tab just parked goes to its workspace, not to a same-path tab restored.
  const [fileWorkspaceGeneration, setFileWorkspaceGeneration] = useState(0);
  const fileWorkspaceGenerationRef = useRef(0);
  const [terminalTabs, setTerminalTabs] = useState<TerminalTab[]>([]);
  const [terminalsRestored, setTerminalsRestored] = useState(false);
  // Subagent tabs remain open within a project; side tabs follow their main session.
  const [agentTabs, setAgentTabs] = useState<{ sessionId: string; label: string; side?: boolean }[]>([]);
  const sideTabOwnerRef = useRef<string | null>(null);
  const sideTabsReadyRef = useRef(false);
  const sideTabsSavedOnWorkspaceSwitchRef = useRef(false);
  const [activeCwd, setActiveCwd] = useState<string | null>(null);
  const activeProjectKeyRef = useRef<string | null>(null);
  const [panelTabOrder, setPanelTabOrder] = useState<string[]>([]);
  // The main chat's long-lived extension UIs, one tab each while they are open (LongLivedUiTab).
  const [longLivedUiFeed, setLongLivedUiFeed] = useState<LongLivedUiFeed | null>(null);
  const longLivedTabs = useSyncExternalStore(
    longLivedUiFeed?.subscribe ?? subscribeNowhere,
    longLivedUiFeed?.getTabs ?? noLongLivedUiTabs,
    noLongLivedUiTabs,
  );
  const allTabs: Tab[] = orderPanelTabs([
    ...fileTabs,
    ...terminalTabs.map((tab) => ({
      id: tab.id,
      label: terminalTabLabel(tab, getFileName(tab.cwd) || tab.cwd),
      filePath: tab.cwd,
      kind: "terminal" as const,
      closing: Boolean(tab.closing),
    })),
    ...agentTabs.map((tab) => {
      const session = tab.side ? sessionCatalog.find((item) => item.id === tab.sessionId) : undefined;
      const label = session ? sideChatTitle(session, translate("agentSwitcher.sideChat"), activeSessionFamily?.subagents ?? []) : tab.label;
      return {
        id: `agent:${tab.sessionId}`,
        label,
        filePath: label,
        kind: (tab.side ? "side" : "agent") as "agent" | "side",
      };
    }),
    ...longLivedTabs.map((tab) => ({
      id: tab.id,
      label: tab.label || translate("chat.extensionPanel"),
      filePath: tab.label || translate("chat.extensionPanel"),
      kind: "extension" as const,
    })),
  ], panelTabOrder);
  const panelTabs = isMobile ? allTabs : allTabs.filter((tab) => tab.kind && tab.kind !== "terminal");
  const workspaceTabs = useMemo(() => orderPanelTabs(fileTabs, panelTabOrder), [fileTabs, panelTabOrder]);
  const dockTabs = allTabs.filter((tab) => tab.kind === "terminal");
  const reorderTab = (source: string, target: string, after: boolean) =>
    setPanelTabOrder(movePanelTab(allTabs.map((tab) => tab.id), source, target, after));
  // A closed tab leaves the saved order, so reopening it appends it like any new tab.
  // A key that changes only with the ids, in JSON: a file tab's id holds its path, and a
  // path may hold any character a separator could be.
  const panelTabIdsKey = JSON.stringify(allTabs.map((tab) => tab.id));
  // The strip's tabs in the order it shows them: a closed shown tab gives way to the last one left.
  const stripKey = JSON.stringify(panelTabs.map((tab) => tab.id));
  const panelStripIds = useMemo(() => JSON.parse(stripKey) as string[], [stripKey]);
  useEffect(() => {
    const open = new Set<string>(JSON.parse(panelTabIdsKey));
    setPanelTabOrder((order) => order.every((id) => open.has(id)) ? order : order.filter((id) => open.has(id)));
  }, [panelTabIdsKey]);

  // Restore PTYs once, before first paint. Resizing past the phone breakpoint
  // must never replay saved tabs over an already running terminal.
  const mobileAtStartup = useRef(isMobile);
  useLayoutEffect(() => {
    try {
      const saved = restoreTerminalTabs(window.sessionStorage.getItem(TERMINAL_TABS_KEY));
      setTerminalTabs(saved.tabs);
      if (saved.activeId) {
        if (mobileAtStartup.current) {
          setActiveFileTabId(saved.activeId);
          setRightPanelOpen(saved.open);
        } else if (saved.open) {
          setDockId(saved.activeId);
        }
      }
    } catch { /* storage is optional */ }
    setTerminalsRestored(true);
  }, []);

  useEffect(() => {
    if (!terminalsRestored) return;
    try {
      window.sessionStorage.setItem(TERMINAL_TABS_KEY, JSON.stringify({
        tabs: terminalTabs.map(({ id, cwd, n }) => ({ id, cwd, n })),
        activeId: isMobile ? activeFileTabId : dockId,
        open: isMobile ? rightPanelOpen : dockId !== null,
      }));
    } catch { /* storage is optional */ }
  }, [terminalTabs, activeFileTabId, rightPanelOpen, terminalsRestored, isMobile, dockId]);

  // Move a phone's active tab back to its desktop location when widening.
  const wasMobile = useRef(isMobile);
  useLayoutEffect(() => {
    const widening = wasMobile.current && !isMobile;
    wasMobile.current = isMobile;
    if (!widening || panelTabs.some((tab) => tab.id === activeFileTabId)) return;
    if (rightPanelOpen && activeFileTabId) {
      if (activeFileTabId.startsWith("file:")) setWorkspaceFileId(activeFileTabId);
      else if (terminalTabs.some((tab) => tab.id === activeFileTabId)) setDockId(activeFileTabId);
    }
    setActiveFileTabId(null);
    setRightPanelOpen(false);
  }, [activeFileTabId, isMobile, panelTabs, rightPanelOpen, terminalTabs]);

  const rememberSideTabs = useCallback((key: string) => {
    try {
      const tabs = agentTabs.filter((tab) => tab.side);
      // A session without side tabs keeps no entry: one per visited session otherwise.
      if (!tabs.length) {
        window.sessionStorage.removeItem(sideTabsKey(key));
        return;
      }
      window.sessionStorage.setItem(sideTabsKey(key), JSON.stringify({
        tabs,
        activeId: tabs.some((tab) => `agent:${tab.sessionId}` === activeFileTabId) ? activeFileTabId : null,
        open: rightPanelOpen,
      }));
    } catch { /* storage is optional */ }
  }, [agentTabs, activeFileTabId, rightPanelOpen]);

  const handleFileViewerStateChange = useCallback((
    generation: number,
    tabId: string,
    viewerRevision: number,
    viewerState: FileViewerState,
  ) => {
    if (generation !== fileWorkspaceGenerationRef.current) {
      saveParkedFileViewerState(fileWorkspaceStatesRef.current, generation, tabId, viewerRevision, viewerState);
      return;
    }
    setFileTabs((prev) => saveFileViewerState(prev, tabId, viewerRevision, viewerState));
  }, []);

  const swapFiles = useCallback((currentKey: string | null, nextKey: string, inherit = false) => {
    const states = fileWorkspaceStatesRef.current;
    const activeFileId = viewerId?.startsWith("file:") ? viewerId : null;
    const current = {
      tabs: fileTabs,
      activeTabId: activeFileId,
      open: Boolean(activeFileId) && (!isMobile || rightPanelOpen),
    };
    // On the first explicit binding keep the files the user was looking at.
    // Navigation to another session, in contrast, starts from that session's own list.
    const copy = inherit && !states.has(nextKey);
    const restored = switchFileWorkspace(states, currentKey, nextKey, current, fileWorkspaceGenerationRef.current);
    const next = copy ? current : restored;
    fileWorkspaceGenerationRef.current += 1;
    setFileWorkspaceGeneration(fileWorkspaceGenerationRef.current);
    setFileTabs(next.tabs);
    setKeptFileTabIds(next.activeTabId ? [next.activeTabId] : []);
    setWorkspaceFileId(next.activeTabId);
    if (isMobile && (!activeFileTabId || activeFileId || activeFileTabId.startsWith("agent:"))) {
      setActiveFileTabId(next.activeTabId);
      if (currentKey) setRightPanelOpen(next.open);
    }
  }, [activeFileTabId, fileTabs, isMobile, rightPanelOpen, viewerId]);

  const changeFileWorkspace = useCallback((currentKey: string | null, nextKey: string) => {
    if (currentKey === nextKey) return;
    if (!followSession) swapFiles(currentKey, nextKey);
    // Subagent tabs are project-scoped; side tabs are saved under their main session.
    setAgentTabs((tabs) => tabs.filter((tab) => tab.side));
    if (sideTabsReadyRef.current && sideTabOwnerRef.current) {
      rememberSideTabs(sideTabOwnerRef.current);
      sideTabsSavedOnWorkspaceSwitchRef.current = true;
    }
    if (!isMobile && activeFileTabId?.startsWith("agent:")) {
      setActiveFileTabId(null);
      if (currentKey) setRightPanelOpen(false);
    }
  }, [activeFileTabId, followSession, isMobile, rememberSideTabs, swapFiles]);

  // Same path format as the chat input's @ autocomplete.
  const handleAtMention = useCallback((relativePath: string, isDir: boolean) => {
    chatInputRef.current?.insertText(buildAtMentionText(relativePath, isDir));
    if (isMobile) { setRightPanelOpen(false); setSidebarOpen(false); }
  }, [isMobile]);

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
  }, [isMobile]);

  // A quoted session's title in the transcript opens it here, as its sidebar
  // row does: the sidebar holds the list and the pick rules (side chats).
  const openSessionInPage = useCallback(
    (sessionId: string) => sidebarControlRef.current?.openSession(sessionId) ?? false,
    [],
  );

  const handleAtMentions = useCallback((entries: Array<{ path: string; isDir: boolean }>) => {
    const mentions = buildAtMentionsText(entries);
    if (mentions) chatInputRef.current?.insertText(mentions);
    if (isMobile) { setRightPanelOpen(false); setSidebarOpen(false); }
  }, [isMobile]);

  const handleFileLineMention = useCallback((relativePath: string, startLine: number, endLine: number) => {
    chatInputRef.current?.insertText(buildFileLineMentionText(relativePath, startLine, endLine));
    if (isMobile) { setRightPanelOpen(false); setSidebarOpen(false); }
  }, [isMobile]);

  const initialSessionId = initialNavigation.sessionId;
  const initialLinkedSessionId = linkedSessionId(initialNavigation);
  // True once the initial ?session= URL param has been resolved (or confirmed absent)
  const [initialSessionRestored, setInitialSessionRestored] = useState<boolean>(() => !initialSessionId);
  const sideTabOwner = activeSessionFamily?.root.id ?? null;
  useEffect(() => {
    if (!catalogLoaded || !initialSessionRestored) return;
    const previous = sideTabOwnerRef.current;
    if (!sideTabsReadyRef.current || previous !== sideTabOwner) {
      if (sideTabsReadyRef.current && previous && !sideTabsSavedOnWorkspaceSwitchRef.current) rememberSideTabs(previous);
      sideTabsSavedOnWorkspaceSwitchRef.current = false;
      sideTabsReadyRef.current = true;
      sideTabOwnerRef.current = sideTabOwner;
      let restored = { tabs: [] as { sessionId: string; label: string; side: true }[], activeId: null as string | null, open: false };
      if (sideTabOwner) {
        try { restored = restoreSideTabs(window.sessionStorage.getItem(sideTabsKey(sideTabOwner)), sideTabOwner, sessionCatalog); }
        catch { /* storage is optional */ }
      }
      setAgentTabs((tabs) => [...tabs.filter((tab) => !tab.side), ...restored.tabs]);
      const nextId = restored.activeId === `agent:${selectedSession?.id}` ? null : restored.activeId;
      if (nextId || activeFileTabId?.startsWith("agent:") || !activeFileTabId) {
        // With no session before (the page's load, a new chat) an empty panel lost no tab.
        const staysOpen = !previous && !activeFileTabId && rightPanelOpen;
        const fallback = isMobile ? fileTabs.at(-1)?.id ?? terminalTabs.at(-1)?.id : null;
        setActiveFileTabId(nextId ?? fallback ?? null);
        setRightPanelOpen(staysOpen || (nextId ? restored.open : Boolean(fallback) && rightPanelOpen));
      }
      return;
    }
    if (sideTabOwner) rememberSideTabs(sideTabOwner);
    sideTabsSavedOnWorkspaceSwitchRef.current = false;
  }, [activeFileTabId, catalogLoaded, fileTabs, initialSessionRestored, rememberSideTabs, rightPanelOpen, selectedSession?.id, sessionCatalog, sideTabOwner, terminalTabs, isMobile]);
  // sessionStorage is empty during SSR. Applying the tab's remembered state
  // in the useState initializer made the first client tree differ from the
  // server HTML (sidebar "select project" vs ""). Restore after mount instead.
  // Root visits land on Home with a fresh composer, so skip auto-restoring a
  // prior session while keeping explicit ?session= / ?cwd= links unchanged.
  useLayoutEffect(() => {
    const tabOpen = getTabOpen();
    if (!initialNavigation.sessionId && !initialNavigation.requestedCwd) {
      skipWorkspaceRestoreRef.current = true;
      if (tabOpen?.kind !== "new") return;
    }
    const next = withTabOpen(initialNavigation, tabOpen);
    if (next === initialNavigation) return;
    setInitialNavigation(next);
    if (next.sessionId) setInitialSessionRestored(false);
  }, [initialNavigation]);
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
  }, [newSessionCwd, selectedSession]);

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
  }, [initialNavigation, router]);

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
  }, [router, sessionCatalog]);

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
  }, [activeCwd, changeFileWorkspace, invalidateWorkspaceRestore, newSessionCwd, router, selectedSession, restoreWorkspaceContext]);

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
    // Skip router.replace when the URL already has this session — calling
    // replace in production Next.js triggers a Suspense remount loop.
    // Tab-memory restore lands on `/` and must write `?session=` so reload
    // and copy-link keep this session.
    if (!isRestore || new URLSearchParams(window.location.search).get("session") !== session.id) {
      router.replace(`?session=${encodeURIComponent(session.id)}`, { scroll: false });
    }
  }, [activeCwd, changeFileWorkspace, invalidateWorkspaceRestore, router, isMobile, newSessionCwd, selectedSession]);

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
  }, [activeCwd, changeFileWorkspace, invalidateWorkspaceRestore, isMobile, newSessionCwd, router, selectedSession]);

  // Global keyboard shortcuts (handles Esc, Ctrl+Alt+N etc.)
  // Ctrl+Alt+N is the sidebar's "+": it starts where that button would, the
  // project's root in place of a removed worktree's folder (#1875).
  useGlobalKeyboardShortcuts({
    onNewSession: (cwd: string) => {
      if (!sidebarControlRef.current?.startNewSession()) handleNewSession(`kb-${Date.now()}`, cwd);
    },
    onSearch: () => {
      flushSync(() => {
        setHomeSidebarOpen(true);
        if (!sidebarOpen) handleSidebarToggle();
        sidebarControlRef.current?.openSessionSearch();
      });
    },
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
  }, [invalidateWorkspaceRestore, router]);

  const deliverSessionNotification = useCallback(({
    kind,
    targetSession,
    title,
    body,
    tag,
  }: {
    kind: NotificationKind;
    targetSession: SessionInfo | null;
    title: string;
    body: string;
    tag?: string;
  }) => {
    if (!("Notification" in window)) return;
    // Switched off: no notification, and no permission prompt for one.
    if (!notificationAllowed(notificationPreferences, kind)) return;

    const fire = () => {
      const sessionUrl = targetSession ? `/?session=${encodeURIComponent(targetSession.id)}` : "/";
      void showBrowserNotification({
        title,
        body,
        sessionUrl,
        tag,
        onClick: () => {
          window.focus();
          closeHome();
          if (targetSession) handleSelectSession(targetSession);
        },
      });
    };

    if (Notification.permission === "granted") {
      fire();
      void setupPushSubscription(locale, notificationPreferences);
    } else if (Notification.permission === "default") {
      void Notification.requestPermission().then((p) => {
        if (p === "granted") {
          fire();
          void setupPushSubscription(locale, notificationPreferences);
        }
      });
    }
  }, [closeHome, handleSelectSession, locale, notificationPreferences]);

  const handleAgentEnd = useCallback((end: AgentEndInfo) => {
    // The sidebar's reload merges the selected session's new row into it
    // (handleSessionsChange), so no list fetch of its own here.
    setRefreshKey((k) => k + 1);
    setExplorerRefreshKey((k) => k + 1);

    if (end.aborted || end.subagentsActive || isHiddenRelation(selectedSession?.relation)) return;
    if (!shouldShowBrowserNotification()) return;
    const targetSession = selectedSession;
    if (targetSession) {
      setHiddenFinishedSessionIds((prev) => {
        if (prev.has(targetSession.id)) return prev;
        const next = new Set(prev);
        next.add(targetSession.id);
        return next;
      });
    }
    deliverSessionNotification({
      kind: "turnComplete",
      targetSession,
      title: (targetSession && sessionNotificationTitle(targetSession)) || translate("i18n.sessionComplete"),
      body: translate(end.failed ? "i18n.taskFailed" : "i18n.taskFinished"),
      tag: targetSession ? `pi-session-complete:${targetSession.id}` : "pi-session-complete",
    });
  }, [deliverSessionNotification, selectedSession, translate]);

  // The badge is for an unseen tab: opening it puts the finished chat on screen.
  useEffect(() => {
    const clearIfSeen = () => {
      if (document.visibilityState !== "visible" || !document.hasFocus()) return;
      setHiddenFinishedSessionIds((prev) => (prev.size === 0 ? prev : new Set()));
    };
    clearIfSeen();
    document.addEventListener("visibilitychange", clearIfSeen);
    window.addEventListener("focus", clearIfSeen);
    return () => {
      document.removeEventListener("visibilitychange", clearIfSeen);
      window.removeEventListener("focus", clearIfSeen);
    };
  }, []);

  const handleAttentionNeeded = useCallback((request: BlockingExtensionUiRequest) => {
    if (isHiddenRelation(selectedSession?.relation)) return;
    if (!shouldShowBrowserNotification()) return;
    if (!claimExtensionAttentionNotification(request, notifiedAttentionRequestIdsRef.current)) return;

    deliverSessionNotification({
      kind: "needsInput",
      targetSession: selectedSession,
      title: translate("i18n.attentionNeeded"),
      body: request.method === "custom"
        ? translate("i18n.extensionInputNeeded")
        : request.title,
      tag: `pi-extension-ui:${request.id}`,
    });
  }, [deliverSessionNotification, selectedSession, translate]);

  const requestTitle = useRequestTitle();
  const handleAutoName = useCallback(async () => {
    const sessionId = selectedSession?.id;
    if (!sessionId || autoNameStatus.kind === "naming") return;
    if (autoNameTimerRef.current) clearTimeout(autoNameTimerRef.current);
    setActiveTopPanel(null);
    setAutoNameStatus({ kind: "naming" });

    try {
      const title = await requestTitle(sessionId);
      setRefreshKey((key) => key + 1);
      if (activeSessionIdRef.current !== sessionId) return;
      setSelectedSession((current) => current?.id === sessionId ? { ...current, name: title } : current);
      toolbarFeedRef.current?.renameSession(sessionId, title);
      setAutoNameStatus({ kind: "success" });
      autoNameTimerRef.current = setTimeout(() => setAutoNameStatus({ kind: "idle" }), 1800);
    } catch (error) {
      if (activeSessionIdRef.current !== sessionId) return;
      const message = errorMessage(error);
      setAutoNameStatus({ kind: "error", message });
      autoNameTimerRef.current = setTimeout(() => setAutoNameStatus({ kind: "idle" }), 5000);
    }
  }, [autoNameStatus.kind, selectedSession?.id, requestTitle]);

  useEffect(() => {
    if (autoNameTimerRef.current) clearTimeout(autoNameTimerRef.current);
    setAutoNameStatus({ kind: "idle" });
  }, [selectedSession?.id]);

  const handleExplorerRefresh = useCallback(() => {
    setExplorerRefreshKey((k) => k + 1);
  }, []);

  // A run's writes show in the file tree as they happen, not only when it ends
  // (#1144): at most one refresh a second, after any tool but the read-only ones.
  const toolEndRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleToolEnd = useCallback((toolName: string) => {
    if (READ_ONLY_TOOL_NAMES.has(toolName) || toolEndRefreshTimerRef.current) return;
    toolEndRefreshTimerRef.current = setTimeout(() => {
      toolEndRefreshTimerRef.current = null;
      setExplorerRefreshKey((k) => k + 1);
    }, TOOL_END_REFRESH_MS);
  }, []);
  useEffect(() => () => {
    if (toolEndRefreshTimerRef.current) clearTimeout(toolEndRefreshTimerRef.current);
  }, []);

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
  }, [handleSelectSession, invalidateWorkspaceRestore, router]);

  // The sidebar calls this when the initial session is not in its list.
  const handleInitialRestoreDone = useCallback(() => {
    setInitialSessionRestored(true);
    if (initialLinkedSessionId) skipWorkspaceRestoreRef.current = true;
  }, [initialLinkedSessionId]);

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
  }, [invalidateWorkspaceRestore, router]);

  const handleOpenFile = useCallback((
    openedPath: string,
    fileName: string,
    options?: { sourceSessionId?: string | null; modeHint?: "diff"; target?: FileLinkTarget },
  ) => {
    // One form per file, so every list opens the same tab and a tree move or
    // delete finds it: a Windows path with `/`, as the tree and chat links write
    // it. The changed files carry the server's `C:\p\a.ts` (path.join).
    const filePath = normalizeFilePathSlashes(openedPath);
    const sourceSessionId = options?.sourceSessionId;
    const modeHint = options?.modeHint;
    const tabId = `file:${filePath}`;
    setFileTabs((prev) => openFileTab(prev, {
      fileName,
      filePath,
      modeHint,
      page: options?.target?.page,
      lines: options?.target?.lines,
      sourceSessionId,
      tabId,
    }));
    if (isMobile) {
      setActiveFileTabId(tabId);
      setRightPanelOpen(true);
      setSidebarOpen(false);
    } else {
      closeHome();
      setActiveTopPanel(null);
      setWorkspaceFileId(tabId);
      if (window.innerWidth < SPLIT_PANEL_MIN_WIDTH) {
        setFilesOpen(false);
        setRightPanelOpen(false);
      }
    }
  }, [closeHome, isMobile]);

  // The explorer moved, renamed or deleted an entry: open tabs of it (or of
  // anything below a folder) follow it or close, parked workspaces included.
  const handleFileEntryMoved = useCallback((from: string, to: string) => {
    moveFileDrafts((filePath) => movedFilePath(filePath, from, to));
    setFileTabs((prev) => retargetFileTabs(prev, from, to));
    setKeptFileTabIds((ids) => ids.map((id) => retargetFileTabId(id, from, to)));
    setActiveFileTabId((id) => (id ? retargetFileTabId(id, from, to) : id));
    setWorkspaceFileId((id) => (id ? retargetFileTabId(id, from, to) : id));
    setPanelTabOrder((order) => order.map((id) => retargetFileTabId(id, from, to)));
    for (const [key, workspace] of fileWorkspaceStatesRef.current) {
      fileWorkspaceStatesRef.current.set(key, {
        ...workspace,
        tabs: retargetFileTabs(workspace.tabs, from, to),
        activeTabId: workspace.activeTabId ? retargetFileTabId(workspace.activeTabId, from, to) : null,
      });
    }
  }, []);

  const handleFileEntryDeleted = useCallback((deleted: string) => {
    dropFileDrafts((filePath) => movedFilePath(filePath, deleted, deleted) !== null);
    const remaining = dropDeletedFileTabs(fileTabs, deleted);
    if (remaining !== fileTabs) {
      const closing = fileTabs.filter((tab) => !remaining.includes(tab)).map((tab) => tab.id);
      const next = panelTabAfterClosing(panelStripIds, closing);
      setFileTabs(remaining);
      setWorkspaceFileId((id) => id && closing.includes(id) ? remaining.at(-1)?.id ?? null : id);
      if (isMobile) {
        setActiveFileTabId((id) => (id && closing.includes(id) ? next : id));
        if (!next) setRightPanelOpen(false);
      }
    }
    for (const [key, workspace] of fileWorkspaceStatesRef.current) {
      const tabs = dropDeletedFileTabs(workspace.tabs, deleted);
      if (tabs === workspace.tabs) continue;
      const activeTabId = tabs.some((tab) => tab.id === workspace.activeTabId) ? workspace.activeTabId : tabs.at(-1)?.id ?? null;
      fileWorkspaceStatesRef.current.set(key, { ...workspace, tabs, activeTabId, open: workspace.open && activeTabId !== null });
    }
  }, [fileTabs, panelStripIds, isMobile]);

  const handleOpenLinkedFile = useCallback((filePath: string, target?: FileLinkTarget) => {
    handleOpenFile(filePath, getFileName(filePath), { sourceSessionId: selectedSession?.id ?? null, target });
  }, [handleOpenFile, selectedSession?.id]);

  const handleOpenTerminal = useCallback((cwd: string) => {
    const existing = terminalTabs.find((tab) => tab.cwd === cwd);
    const tab = existing ?? newTerminalTab(cwd);
    if (!existing) setTerminalTabs((tabs) => [...tabs, tab]);
    if (isMobile) {
      setActiveFileTabId(tab.id);
      setRightPanelOpen(true);
      setSidebarOpen(false);
    } else {
      if (dockRight) setRightPanelOpen(false);
      setDockId(tab.id);
    }
  }, [terminalTabs, isMobile, dockRight]);

  // A terminal's + button: another shell in the same folder, in a tab of its own.
  const handleNewTerminal = useCallback((cwd: string) => {
    const tab = newTerminalTab(cwd);
    // Numbered from the tabs as the update finds them, so two quick clicks get different numbers.
    setTerminalTabs((tabs) => [...tabs, { ...tab, n: nextTerminalNumber(tabs, cwd) }]);
    if (isMobile) setActiveFileTabId(tab.id);
    else setDockId(tab.id);
  }, [isMobile]);

  // Subagent work opens in a right-panel tab instead of hijacking the main chat.
  const handleOpenSubagentTab = useCallback((sessionId: string, label: string, side?: boolean) => {
    setAgentTabs((prev) => prev.some((tab) => tab.sessionId === sessionId)
      ? prev
      : [...prev, { sessionId, label, ...(side ? { side: true } : {}) }]);
    setActiveFileTabId(`agent:${sessionId}`);
    setRightPanelOpen(true);
    if (isMobile) setSidebarOpen(false);
  }, [isMobile]);

  // The agent switcher's side-panel button: opens a subagent's tab, or closes
  // it when the open panel already has it (the panel closes with its last tab).
  // The switcher stays open beside the panel, except on phones, where the
  // panel covers the chat.
  const openSubagentTabIds = useMemo(
    () => new Set(rightPanelOpen ? agentTabs.map((tab) => tab.sessionId) : []),
    [agentTabs, rightPanelOpen],
  );
  const handleToggleSubagentTab = (sessionId: string, label: string, side?: boolean) => {
    if (openSubagentTabIds.has(sessionId)) {
      handleCloseFileTab(`agent:${sessionId}`);
      return;
    }
    if (isMobile) setActiveTopPanel(null);
    handleOpenSubagentTab(sessionId, label, side);
  };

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
  }, [handleOpenSubagentTab]);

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
  }, [handleSelectSession, openSideChatTab, sessionCatalog, translate]);

  // `/side` landed (hooks/useAgentSession): open the forked chat's tab, seed
  // its composer when the command carried a prompt, and refresh the list so
  // the family's badge folds the new member in. A fork that landed after the
  // main chat moved on leaves its tab with its own session.
  const handleSideSession = useCallback((session: SessionInfo, prompt: string | null) => {
    if (prompt) setSideChatPrompts((prev) => ({ ...prev, [session.id]: prompt }));
    setSessionCatalog((prev) => [session, ...prev.filter((item) => item.id !== session.id)]);
    openSideChatTab(session, translate("agentSwitcher.sideChat"));
    setRefreshKey((key) => key + 1);
  }, [openSideChatTab, translate]);

  // The switcher's New side chat, on the main agent's row, whichever family member the main chat
  // shows, and with a prompt and a name the file preview's Ask in side chat.
  const handleNewSideChat = useCallback(async (sourceSessionId: string, prompt: string | null = null, name?: string) => {
    const result = await createSideChat(sourceSessionId, translate, name);
    if ("error" in result) return result.error;
    if (isMobile) setActiveTopPanel(null);
    handleSideSession(result.session, prompt);
    return null;
  }, [handleSideSession, isMobile, translate]);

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
  } : undefined, [handleNewSideChat, isMobile, quoteSelectionEnabled, quoteSourceSessionId]);

  // A side chat's first prompt names it: read the name when a run in an open tab starts or ends.
  const runningSideTabs = agentTabs.filter((tab) => tab.side && runningSessionIds.has(tab.sessionId)).map((tab) => tab.sessionId).join();
  useEffect(() => {
    if (runningSideTabs) setRefreshKey((key) => key + 1);
  }, [runningSideTabs]);

  const handleTerminalClosed = (tab: TerminalTab) => {
    const replacement = tab.closing === "restart" ? newTerminalTab(tab.cwd, tab.n) : null;
    const next = panelTabAfterClosing(panelStripIds, [tab.id], replacement?.id);
    setTerminalTabs((tabs) => tabs.flatMap((item) => item.id !== tab.id ? [item] : replacement ? [replacement] : []));
    const nextDock = panelTabAfterClosing(dockTabs.map((item) => item.id), [tab.id], replacement?.id);
    setDockId((current) => current === tab.id ? nextDock : current);
    if (isMobile) {
      setActiveFileTabId((current) => current !== tab.id ? current : next);
      if (!next) setRightPanelOpen(false);
    }
  };

  // A long-lived UI opening shows its tab at once, as pi's TUI shows the component (a phone
  // swaps the chat for the panel, as opening a file does). One the page saw before, replayed
  // when the chat comes back to its session, only returns as a tab. A closed one's tab goes,
  // and the panel closes with its last tab.
  const seenLongLivedTabsRef = useRef(new Set<string>());
  const longLivedTabIds = longLivedTabs.map((tab) => tab.id).join("\n");
  const previousLongLivedTabIdsRef = useRef<readonly string[]>([]);
  useEffect(() => {
    const ids = longLivedTabIds ? longLivedTabIds.split("\n") : [];
    const previous = previousLongLivedTabIdsRef.current;
    previousLongLivedTabIdsRef.current = ids;
    const opened = ids.filter((id) => !seenLongLivedTabsRef.current.has(id));
    for (const id of opened) seenLongLivedTabsRef.current.add(id);
    const newest = opened.at(-1);
    if (newest) {
      setActiveFileTabId(newest);
      setRightPanelOpen(true);
      if (isMobile) {
        setSidebarOpen(false);
        setActiveTopPanel(null);
        setMobileToolbarMoreOpen(false);
      }
      return;
    }
    const closed = previous.filter((id) => !ids.includes(id));
    if (closed.length === 0) return;
    // The strip no longer has the closed UIs' tabs.
    const next = panelTabAfterClosing(panelStripIds, closed);
    setActiveFileTabId((current) => current && closed.includes(current) ? next : current);
    if (!next) setRightPanelOpen(false);
  }, [longLivedTabIds, isMobile, panelStripIds]);

  const handleCloseFileTab = useCallback((tabId: string) => {
    // A long-lived UI closes itself: its card is cancelled, or its TUI gets Esc, and its tab
    // goes once the UI is gone.
    if (tabId.startsWith(LONG_LIVED_UI_TAB_PREFIX)) {
      longLivedUiFeed?.close(tabId.slice(LONG_LIVED_UI_TAB_PREFIX.length));
      return;
    }
    if (terminalTabs.some((tab) => tab.id === tabId)) {
      setTerminalTabs((tabs) => tabs.map((tab) => tab.id === tabId && !tab.closing ? { ...tab, closing: "close" } : tab));
      return;
    }
    // A file with unsaved edits asks first; closing its tab ends the edit.
    const fileTab = tabId.startsWith("file:") ? fileTabs.find((tab) => tab.id === tabId) : undefined;
    if (fileTab?.filePath) {
      if (
        hasUnsavedFileDraft(fileTab.filePath)
        && !window.confirm(translate("files.discardEdit", { file: fileTab.label }))
      ) return;
      endFileDraft(fileTab.filePath);
    }
    const next = panelTabAfterClosing(panelStripIds, [tabId]);
    if (tabId.startsWith("agent:")) {
      setAgentTabs((tabs) => tabs.filter((tab) => `agent:${tab.sessionId}` !== tabId));
    } else {
      setFileTabs((tabs) => tabs.filter((tab) => tab.id !== tabId));
      const nextFile = panelTabAfterClosing(workspaceTabs.map((tab) => tab.id), [tabId]);
      setWorkspaceFileId((cur) => cur === tabId ? nextFile : cur);
      if (!isMobile) return;
    }
    setActiveFileTabId((cur) => (cur === tabId ? next : cur));
    if (!next) setRightPanelOpen(false);
  }, [terminalTabs, longLivedUiFeed, panelStripIds, fileTabs, translate, workspaceTabs, isMobile]);

  // An extension's ctx.shutdown() ended the session's runtime, as pi quits: leave it the
  // way a deleted session is left (the refreshed list shows whether its file remains).
  const handleSessionEnded = useCallback((sessionId: string) => {
    const shown = selectedSessionRef.current?.id === sessionId;
    handleSessionDeleted(sessionId);
    // Ended or deleted elsewhere: what was typed there goes to the fresh composer in its place.
    const draftKey = activeNewSessionDraftKeyRef.current;
    if (shown && draftKey) {
      const input = chatInputRef.current;
      if (input) input.rekeyDraft(sessionId, draftKey);
      else rekeyDraft(sessionId, draftKey);
    }
    handleCloseFileTab(`agent:${sessionId}`);
  }, [handleSessionDeleted, handleCloseFileTab]);

  // The Agents switcher's Delete on a side chat or a settled subagent: its tab
  // goes with it, and the main chat showing it goes back to the parent, as the
  // Main agent row does (`handleSessionDeleted` would leave the family for a
  // fresh composer).
  const handleDeleteFamilyMember = useCallback(async (sessionId: string, root: SessionInfo): Promise<string | null> => {
    const result = await deleteFamilyMember(sessionId);
    if (result) return result.error;
    clearDraft(sessionId);
    handleCloseFileTab(`agent:${sessionId}`);
    if (selectedSessionRef.current?.id === sessionId) {
      handleSelectSession(root);
      setRefreshKey((key) => key + 1);
    } else {
      handleSessionDeleted(sessionId);
    }
    return null;
  }, [handleCloseFileTab, handleSelectSession, handleSessionDeleted]);

  // One session, one chat: opening a subagent or side chat in the main chat closes its tab.
  const selectedSessionId = selectedSession?.id;
  useEffect(() => {
    if (agentTabs.some((tab) => tab.sessionId === selectedSessionId)) handleCloseFileTab(`agent:${selectedSessionId}`);
  }, [agentTabs, handleCloseFileTab, selectedSessionId]);

  const handleViewFullHistory = useCallback(() => {
    if (!selectedSession) return;
    window.open(
      `/api/sessions/${encodeURIComponent(selectedSession.id)}/export?inline=1`,
      "_blank",
      "noopener,noreferrer",
    );
  }, [selectedSession]);

  // Show chat area if a session is selected, or if we have a cwd to start a new session in
  const effectiveNewSessionCwd = newSessionCwd ?? (selectedSession === null && activeCwd ? activeCwd : null);
  const newSessionDraftKey = selectedSession === null && effectiveNewSessionCwd
    ? newSessionDraftKeyFor(newSessionDraftId, effectiveNewSessionCwd)
    : null;
  useLayoutEffect(() => {
    activeNewSessionDraftKeyRef.current = newSessionDraftKey;
  }, [newSessionDraftKey]);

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
  }, [effectiveNewSessionCwd, selectedSession]);
  // The folder picker answers later: its pick runs the newest closure, guard included.
  const pickNewSessionContextRef = useRef(handlePickNewSessionContext);
  pickNewSessionContextRef.current = handlePickNewSessionContext;
  const handleOpenFolderForNewSession = useCallback((opener: HTMLElement | null) => {
    sidebarControlRef.current?.openFolderForNewSession((target) => pickNewSessionContextRef.current(target, "project"), opener);
  }, []);
  const handleDefaultDirectoryForNewSession = useCallback(() => {
    sidebarControlRef.current?.openDefaultDirectoryForNewSession((target) => pickNewSessionContextRef.current(target, "project"));
  }, []);
  // The page shown before a project is picked: each choice starts a new
  // session in its folder, as a group's "+" does.
  const startNewSessionHere = useCallback((target: NewSessionTarget) => {
    sidebarControlRef.current?.startNewSessionIn(target);
  }, []);
  const handleStarterProject = useCallback(() => {
    sidebarControlRef.current?.openStarterProjectForNewSession(startNewSessionHere);
  }, [startNewSessionHere]);
  const handleEmptyProject = useCallback(() => {
    sidebarControlRef.current?.openDefaultDirectoryForNewSession(startNewSessionHere);
  }, [startNewSessionHere]);
  const handleOpenFolderProject = useCallback((opener: HTMLElement) => {
    sidebarControlRef.current?.openFolderForNewSession(startNewSessionHere, opener);
  }, [startNewSessionHere]);
  const handleRefreshNewSessionWorktrees = useCallback(() => {
    sidebarControlRef.current?.refreshWorktrees();
  }, []);
  const handleCreateNewSessionWorktree = useCallback(async (project: ProjectChoice, branch: string) => {
    const control = sidebarControlRef.current;
    if (!control) throw new Error("The session sidebar is not mounted");
    const result = await control.createWorktree(project, branch);
    // The bar moves there next, before any report lists it.
    if ("path" in result) newSessionMoveRef.current = { cwd: result.path, project, branch };
    return result;
  }, []);
  const handleNewSessionBarFocusDone = useCallback(() => {
    newSessionBarFocusRef.current = null;
  }, []);
  const chatCwd = selectedSession?.cwd ?? effectiveNewSessionCwd;
  const chatContext = chatCwd ? contextForCwd(sidebarNewSessionContext, chatCwd, newSessionMoveRef.current) : null;
  const workspaceProjectName = chatContext
    ? (chatContext.project.alias?.trim() || projectNameOf(chatContext.project.root))
    : null;
  const workspaceBranch = chatContext?.worktrees?.find(
    (worktree) => worktree.path === (chatContext.currentWorktreePath ?? chatContext.cwd),
  )?.branch ?? null;
  // A session just created has no projectKey until the session list answers.
  const chatProjectKey = selectedSession?.projectKey ?? chatContext?.project.key ?? null;
  const newSessionContextBar = selectedSession === null && chatContext ? (
    <NewSessionContextBar
      context={chatContext}
      mobile={isMobile}
      initialFocus={newSessionBarFocusRef.current}
      onInitialFocusDone={handleNewSessionBarFocusDone}
      onPick={handlePickNewSessionContext}
      onUseDefaultDirectory={handleDefaultDirectoryForNewSession}
      onOpenFolder={handleOpenFolderForNewSession}
      onRefreshWorktrees={handleRefreshNewSessionWorktrees}
      onCreateWorktree={handleCreateNewSessionWorktree}
    />
  ) : null;
  const showChat = selectedSession !== null || effectiveNewSessionCwd !== null;
  const projectTrustCwd = selectedSession?.cwd ?? effectiveNewSessionCwd;
  const hasRecentProjects = useMemo(
    () => sessionCatalog.some((session) => Boolean(session.projectRoot ?? session.cwd)),
    [sessionCatalog],
  );
  // While restoring initial session or waiting for the first session list to pick a project,
  // hold off on the no-project onboarding cards so returning users do not see them flash.
  const showPlaceholder = showsProjectPlaceholder({
    initialSessionRestored,
    showChat,
    catalogLoaded,
    activeCwd,
    requestedCwd: initialNavigation.requestedCwd,
    hasRecentProjects,
  });
  // "Get started" before a project is picked: the model step's grey title while none is available.
  const noModelsAvailable = useNoModelsAvailable(showPlaceholder && !activeCwd, modelsRefreshKey);

  // The Debug button shows with a chat only: without one, its panel would have nothing to close it.
  useEffect(() => {
    if (!showChat) setActiveTopPanel((panel) => panel === "debug" ? null : panel);
  }, [showChat]);

  useEffect(() => {
    setProjectTrust(null);
    setProjectTrustDialogOpen(false);
    setProjectTrustError(null);
    if (!projectTrustCwd) return;

    const controller = new AbortController();
    // The answer also lists the project's MCP servers (`mcpFile`, `mcpServers`), unused here: the
    // trust dialog fetches the listing again when it opens, since the file can change in between.
    fetch(`/api/project-trust?cwd=${encodeURIComponent(projectTrustCwd)}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await readJsonOrThrow<ProjectTrustStatus>(response);
        setProjectTrust(data);
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Failed to load project trust:", error);
      });
    return () => controller.abort();
  }, [projectTrustCwd]);

  const handleTrustProject = useCallback(async () => {
    if (!projectTrustCwd || projectTrustBusy) return;
    setProjectTrustBusy(true);
    setProjectTrustError(null);
    try {
      const response = await fetch("/api/project-trust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cwd: projectTrustCwd }),
      });
      const data = await response.json() as ProjectTrustStatus & Partial<McpErrorResponse>;
      if (!response.ok || data.error) {
        // The dialog translates the reason; the English error is only its diagnostic.
        setProjectTrustError({ error: data.error ?? `HTTP ${response.status}`, ...(data.reason ? { reason: data.reason } : {}) });
        return;
      }
      setProjectTrust(data);
      setProjectTrustDialogOpen(false);
      setModelsRefreshKey((key) => key + 1);
      setSessionKey((key) => key + 1);
    } catch (error) {
      setProjectTrustError({ error: errorMessage(error) });
    } finally {
      setProjectTrustBusy(false);
    }
  }, [projectTrustBusy, projectTrustCwd]);

  // The restricted-mode banner and Settings › MCP's trust notice open the same dialog.
  const openProjectTrustDialog = useCallback(() => {
    setProjectTrustError(null);
    setProjectTrustDialogOpen(true);
  }, []);

  // Settings › MCP added a project server: `.pi/mcp.json` alone makes a folder require trust, and a
  // fresh folder was trusted in the same step. Every mounted section reloads in place on the new
  // status (projectTrustReloadKey); nothing was rebuilt, so the chat needs no new session key.
  const handleProjectTrustChanged = useCallback((cwd: string, status: ProjectTrustStatus) => {
    if (cwd === projectTrustCwd) setProjectTrust(status);
  }, [projectTrustCwd]);

  const activeFileTab = fileTabs.find((tab) => tab.id === viewerId) ?? null;
  // Subagent work tabs: like files, only the active one is mounted.
  const activeAgentTab = agentTabs.find((tab) => `agent:${tab.sessionId}` === activeFileTabId) ?? null;
  const activeLongLivedTab = longLivedTabs.find((tab) => tab.id === activeFileTabId) ?? null;
  const activeCwdName = activeCwd ? getFileName(activeCwd) || activeCwd : null;
  const windowTitle = activeCwdName ? `${activeCwdName} - ${APP_NAME}` : APP_NAME;

  useEffect(() => {
    const syncWindowTitle = () => {
      if (document.title !== windowTitle) document.title = windowTitle;
    };

    syncWindowTitle();
    const observer = new MutationObserver(syncWindowTitle);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [windowTitle]);

  const revealChat = useCallback(() => {
    closeHome();
    // In split mode the file stays pinned on the right while switching sessions;
    // in single-pane mode return to the transcript and keep tabs in the strip.
    if (!sessionSplit) setWorkspaceFileId(null);
  }, [closeHome, sessionSplit]);
  const homeActions = useHomeWorkspaceActions(revealChat, handleSelectSession, handleSelectSideChat, handleNewSession);
  const openHome = () => {
    noteSessionNavigation();
    invalidateWorkspaceRestore();
    setActiveTopPanel(null);
    setMobileToolbarMoreOpen(false);
    if (isMobile) {
      setSidebarOpen(false);
      setRightPanelOpen(false);
    }
    setHomeSidebarOpen(false);
    setWorkspaceFileId(null);
    skipWorkspaceRestoreRef.current = true;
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
    home.show();
    router.replace(typeof window !== "undefined" ? window.location.pathname : "/", { scroll: false });
  };
  const openHomeSearch = () => {
    // The shared search input must become visible while the click can still
    // focus the keyboard on mobile.
    flushSync(() => {
      setHomeSidebarOpen(true);
      if (!sidebarOpen) handleSidebarToggle();
      sidebarControlRef.current?.openSessionSearch();
    });
  };

  const sidebarContent = (
    <>
      <SessionSidebar
        selectedSessionId={home.open ? null : (selectedSession?.id ?? null)}
        mountedSessionId={selectedSession?.id ?? null}
        {...homeActions}
        home={{
          open: home.open,
          onCatalog: home.setCatalog,
          renderEntry: (fitHeader) => <HomeEntry active={home.open} onOpen={openHome} onWidthChange={fitHeader} />,
        }}
        controlRef={sidebarControlRef}
        onNewSessionContextChange={handleSidebarNewSessionContext}
        visible={showSessions}
        desktopFilesHost={isMobile ? undefined : filesHost}
        desktopFilesVisible={filesVisible}
        desktopActiveFilePath={activeFileTab?.filePath}
        onDesktopFilesOpen={openDesktopFiles}
        onDesktopFilesClose={closeRightPanel}
        initialSessionId={initialSessionId}
        initialSessionLinked={initialLinkedSessionId !== null}
        skipInitialProjectSelection={initialNavigation.requestedCwd !== null}
        onInitialRestoreDone={handleInitialRestoreDone}
        refreshKey={refreshKey}
        onSessionDeleted={handleSessionDeleted}
        selectedCwd={selectedSession?.cwd ?? newSessionCwd ?? null}
        onCwdChange={handleCwdChange}
        onOpenFile={handleOpenFile}
        onFileEntryMoved={handleFileEntryMoved}
        onFileEntryDeleted={handleFileEntryDeleted}
        onOpenTerminal={handleOpenTerminal}
        explorerRefreshKey={explorerRefreshKey}
        onExplorerRefresh={handleExplorerRefresh}
        onAtMention={handleAtMention}
        onAtMentions={handleAtMentions}
        onInsertSessionReference={handleInsertSessionReference}
        onBackgroundTaskDone={handleBackgroundTaskDone}
        hiddenFinishedSessionIds={hiddenFinishedSessionIds}
        onRunningSessionIdsChange={handleRunningSessionIdsChange}
        onSessionsChange={handleSessionsChange}
      />
      <div className="sidebar-footer">
        <button
          type="button"
          className="sidebar-footer-search"
          onClick={openHomeSearch}
          title={translate("sidebar.searchSessions")}
          aria-label={translate("sidebar.searchSessions")}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <span className="sidebar-footer-search-label">{translate("sidebar.searchSessions")}</span>
          <kbd className="sidebar-footer-kbd" aria-hidden="true">⌘K</kbd>
        </button>
        <div className="sidebar-footer-actions">
          <button
            type="button"
            className="sidebar-footer-button"
            onClick={openHome}
            title={homeCopy[locale].allProjects}
            aria-label={homeCopy[locale].allProjects}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
            </svg>
            <span>{homeCopy[locale].allProjects}</span>
          </button>
          <button
            type="button"
            className="sidebar-footer-button"
            onClick={() => {
              setSettingsOpenAtHome(true);
              setSettingsModelsTarget(null);
              setSettingsSection(getLastSettingsSection(projectTrustCwd));
            }}
            title={translate("common.settings")}
            aria-label={translate("common.settings")}
          >
            <SettingsSectionIcon section="general" size={14} strokeWidth={2} />
            <span>{translate("common.settings")}</span>
          </button>
        </div>
      </div>
    </>
  );

  const renderProjectTrustWarning = (mobileBanner: boolean) => {
    if (!showChat || !projectTrust?.requiresTrust || projectTrust.trusted) return null;
    return (
      <button
        type="button"
        onClick={openProjectTrustDialog}
        title={translate("trust.resourcesNotLoaded")}
        aria-label={translate("trust.resourcesNotLoaded")}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: mobileBanner ? "flex-start" : "center",
          gap: 6,
          width: mobileBanner ? "100%" : undefined,
          minHeight: mobileBanner ? 32 : undefined,
          height: mobileBanner ? undefined : "100%",
          padding: mobileBanner ? "6px 12px" : "0 12px",
          background: mobileBanner ? "color-mix(in srgb, #d97706 8%, var(--bg-panel))" : "none",
          border: "none",
          borderRight: mobileBanner ? "none" : "1px solid var(--border)",
          borderBottom: mobileBanner ? "1px solid var(--border)" : "none",
          color: "var(--warning)",
          cursor: "pointer",
          flexShrink: 0,
          fontSize: "calc(12px + var(--ui-font-size-offset, 0px))",
          fontWeight: 500,
          lineHeight: "16px",
          textAlign: "left",
        }}
        data-mobile-trust-banner={mobileBanner ? "true" : undefined}
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          style={{ flexShrink: 0 }}
        >
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
          <path d="M12 8v4" />
          <path d="M12 16h.01" />
        </svg>
        <span className={mobileBanner ? undefined : "top-bar-label"}>{translate("trust.resourcesNotLoaded")}</span>
      </button>
    );
  };

  // While subagents run: their count, ringed by a spinner; otherwise all of them.
  const renderAgentsBadge = (badge: { count: number; running: boolean }, mobile: boolean) => (
    <span
      aria-hidden="true"
      style={{
        position: "relative",
        minWidth: 15, height: 15, padding: "0 4px", display: "grid", placeItems: "center",
        borderRadius: 7,
        background: badge.running ? "color-mix(in srgb, var(--accent) 22%, var(--bg-panel))" : "var(--bg-selected)",
        color: "var(--accent)",
        fontSize: 10, lineHeight: 1, fontVariantNumeric: "tabular-nums",
        fontWeight: badge.running ? 600 : undefined,
        ...(mobile ? { position: "absolute", top: 3, right: 3, minWidth: 13, height: 13, padding: "0 3px", fontSize: 9 } : {}),
      }}
    >
      {badge.running && (
        <svg
          className="animate-spin motion-reduce:animate-none"
          viewBox="0 0 24 24" fill="none" aria-hidden="true"
          style={{ position: "absolute", top: -3, left: -3, width: "calc(100% + 6px)", height: "calc(100% + 6px)", pointerEvents: "none" }}
        >
          <circle cx="12" cy="12" r="11" stroke="currentColor" strokeWidth="2" opacity="0.2" />
          <path d="M23 12a11 11 0 0 0-11-11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )}
      {badge.count}
    </span>
  );

  // The Agents switcher's button. A narrow phone shows it left of the More button instead of
  // folding it into that menu: the bar has the room, and the badge stays in sight.
  const renderAgentsButton = (mobile: boolean) => (
    <button
      ref={agentsButtonRef}
      data-top-panel-button="agents"
      type="button"
      // On a narrow phone it sits outside the More menu, so it leaves that menu as it is.
      onClick={() => toggleTopPanel("agents", mobile && !isNarrowMobile)}
      disabled={!activeSessionFamily}
      title={agentsButtonLabel}
      aria-label={agentsButtonLabel}
      aria-pressed={activeTopPanel === "agents"}
      style={{
        position: "relative",
        display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
        width: mobile ? TOP_BAR_ICON_BUTTON_SIZE : undefined,
        height: "100%", padding: mobile ? 0 : "0 12px",
        background: activeTopPanel === "agents" ? "var(--bg-selected)" : "none",
        border: "none",
        borderTop: activeTopPanel === "agents" ? "2px solid var(--accent)" : "2px solid transparent",
        borderRight: "1px solid var(--border)",
        color: activeTopPanel === "agents" ? "var(--text)" : activeSessionFamily ? "var(--text-muted)" : "var(--text-dim)",
        cursor: activeSessionFamily ? "pointer" : "not-allowed", opacity: activeSessionFamily ? 1 : 0.45,
        flexShrink: 0, fontSize: "calc(12px + var(--ui-font-size-offset, 0px))", fontWeight: 500, lineHeight: "16px", whiteSpace: "nowrap",
      }}
      data-mobile-toolbar-action={mobile ? "agents" : undefined}
    >
      <svg width={mobile ? 16 : 13} height={mobile ? 16 : 13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="5" y="7" width="14" height="11" rx="2" /><path d="M9 11h.01M15 11h.01M9 15h6M12 7V4M10 4h4" />
      </svg>
      {!mobile && <span className="top-bar-label">{translate("agentSwitcher.title")}</span>}
      {agentsBadge && agentsBadge.count > 0 && renderAgentsBadge(agentsBadge, mobile)}
    </button>
  );

  const renderChatToolbarActions = (mobile: boolean) => {
    if (!mobile && !showChat) return null;
    return (
      <div style={{ display: "flex", alignItems: "stretch", height: "100%" }}>
        <button
          type="button"
          onClick={() => {
            handleViewFullHistory();
            if (mobile && isNarrowMobile) setMobileToolbarMoreOpen(true);
          }}
          disabled={!selectedSession}
          title={selectedSession ? translate("history.full") : translate("history.unsaved")}
          aria-label={translate("history.full")}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            width: mobile ? TOP_BAR_ICON_BUTTON_SIZE : undefined,
            height: "100%",
            padding: mobile ? 0 : "0 12px",
            background: "none",
            border: "none",
            borderTop: "2px solid transparent",
            borderRight: "1px solid var(--border)",
            color: selectedSession ? "var(--text-muted)" : "var(--text-dim)",
            cursor: selectedSession ? "pointer" : "not-allowed",
            opacity: selectedSession ? 1 : 0.45,
            flexShrink: 0,
            fontSize: "calc(12px + var(--ui-font-size-offset, 0px))",
            fontWeight: 500,
            lineHeight: "16px",
            whiteSpace: "nowrap",
          }}
          onMouseEnter={(event) => {
            if (!selectedSession) return;
            event.currentTarget.style.color = "var(--text)";
            event.currentTarget.style.background = "var(--bg-hover)";
          }}
          onMouseLeave={(event) => {
            event.currentTarget.style.color = selectedSession ? "var(--text-muted)" : "var(--text-dim)";
            event.currentTarget.style.background = "none";
          }}
          data-mobile-toolbar-action={mobile ? "history" : undefined}
        >
          <svg
            width={mobile ? 16 : 12}
            height={mobile ? 16 : 12}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              color: selectedSession ? "var(--text-muted)" : "var(--text-dim)",
              flexShrink: 0,
            }}
            aria-hidden="true"
          >
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5" />
            <path d="M12 7v5l3 2" />
          </svg>
          {!mobile && <span className="top-bar-label">{translate("history.label")}</span>}
        </button>
        {(() => {
          // 上下文压缩后当前消息可能不再包含 user 消息，需同时参考会话文件的消息总数。
          const hasMessages = Boolean(
            selectedSession
            && ((sessionStats?.userMessages ?? 0) > 0 || selectedSession.messageCount > 0),
          );
          const disabled = !selectedSession || selectedSession.transient || !hasMessages || autoNameStatus.kind === "naming";
          const isSuccess = autoNameStatus.kind === "success";
          const isError = autoNameStatus.kind === "error";
          const label = autoNameStatus.kind === "naming"
            ? translate("title.generating")
            : isSuccess
              ? translate("title.updated")
              : isError
                ? translate("title.failed")
                : translate("title.generate");
          const title = !selectedSession || selectedSession.transient
            ? translate("title.unsaved")
            : !hasMessages
              ? translate("title.noMessages")
              : isError
                ? autoNameStatus.message
                : translate("title.generateSession");

          return (
            <button
              type="button"
              onClick={() => {
                void handleAutoName();
                if (mobile && isNarrowMobile) setMobileToolbarMoreOpen(true);
              }}
              disabled={disabled}
              title={title}
              aria-label={label}
              style={{
                display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                width: mobile ? TOP_BAR_ICON_BUTTON_SIZE : undefined,
                height: "100%", padding: mobile ? 0 : "0 12px",
                background: "none", border: "none",
                borderTop: "2px solid transparent",
                borderRight: "1px solid var(--border)",
                color: isError ? "var(--danger)" : isSuccess ? "var(--accent)" : disabled ? "var(--text-dim)" : "var(--text-muted)",
                cursor: disabled ? "not-allowed" : "pointer",
                opacity: disabled && autoNameStatus.kind !== "naming" ? 0.45 : 1,
                flexShrink: 0, fontSize: "calc(12px + var(--ui-font-size-offset, 0px))", fontWeight: 500, lineHeight: "16px", whiteSpace: "nowrap",
              }}
              onMouseEnter={(event) => {
                if (disabled) return;
                event.currentTarget.style.color = isError ? "var(--danger)" : "var(--text)";
                event.currentTarget.style.background = "var(--bg-hover)";
              }}
              onMouseLeave={(event) => {
                event.currentTarget.style.color = isError ? "var(--danger)" : isSuccess ? "var(--accent)" : disabled ? "var(--text-dim)" : "var(--text-muted)";
                event.currentTarget.style.background = "none";
              }}
              data-mobile-toolbar-action={mobile ? "name" : undefined}
            >
              {autoNameStatus.kind === "naming" ? (
                <svg className="animate-spin" width={mobile ? 16 : 13} height={mobile ? 16 : 13} viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" opacity="0.25" />
                  <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              ) : isSuccess ? (
                <svg width={mobile ? 16 : 13} height={mobile ? 16 : 13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg width={mobile ? 16 : 13} height={mobile ? 16 : 13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m15 4 5 5L7 22l-5-5Z" />
                  <path d="m14 5 5 5" />
                  <path d="M6 4V2M5 3H3M19 19v3M17.5 20.5h3" />
                </svg>
              )}
              {!mobile && <span className="top-bar-label">{label}</span>}
            </button>
          );
        })()}
        {!(mobile && isNarrowMobile) && renderAgentsButton(mobile)}
        {sessionHasBranches && (
          // Its panel is the BranchNavigator after the bar's buttons: inside the desktop
          // group it would sit in a size container, which holds `position: fixed`.
          <button
            type="button"
            data-top-panel-button="branches"
            onClick={() => toggleTopPanel("branches", mobile)}
            title={translate("i18n.branches")}
            aria-label={translate("i18n.branches")}
            aria-pressed={activeTopPanel === "branches"}
            style={{
              display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
              width: mobile ? TOP_BAR_ICON_BUTTON_SIZE : undefined,
              height: "100%", padding: mobile ? 0 : "0 12px",
              background: activeTopPanel === "branches" ? "var(--bg-selected)" : "none",
              border: "none",
              borderTop: activeTopPanel === "branches" ? "2px solid var(--accent)" : "2px solid transparent",
              borderRight: "1px solid var(--border)",
              color: activeTopPanel === "branches" ? "var(--text)" : "var(--text-muted)",
              cursor: "pointer", flexShrink: 0, fontSize: "calc(12px + var(--ui-font-size-offset, 0px))", fontWeight: 500, lineHeight: "16px", whiteSpace: "nowrap",
            }}
            onMouseEnter={(event) => { event.currentTarget.style.color = "var(--text)"; }}
            onMouseLeave={(event) => {
              event.currentTarget.style.color = activeTopPanel === "branches" ? "var(--text)" : "var(--text-muted)";
            }}
            data-mobile-toolbar-action={mobile ? "branches" : undefined}
          >
            <svg width={mobile ? 16 : 12} height={mobile ? 16 : 12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: branchTree.length > 0 ? "var(--accent)" : "var(--text-dim)", flexShrink: 0 }} aria-hidden="true">
              <line x1="6" y1="3" x2="6" y2="15" />
              <circle cx="18" cy="6" r="3" />
              <circle cx="6" cy="18" r="3" />
              <path d="M18 9a9 9 0 0 1-9 9" />
            </svg>
            {!mobile && <span className="top-bar-label">{translate("i18n.branches")}</span>}
          </button>
        )}
        <button
          ref={systemBtnRef}
          type="button"
          data-top-panel-button="system"
          onClick={() => handleSystemInfoToggle("system", mobile)}
          disabled={mobile && !showChat}
          title={translate("system.prompt")}
          aria-label={translate("system.prompt")}
          aria-pressed={activeTopPanel === "system"}
          style={{
            display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
            width: mobile ? TOP_BAR_ICON_BUTTON_SIZE : undefined,
            height: "100%", padding: mobile ? 0 : "0 12px",
            background: activeTopPanel === "system" ? "var(--bg-selected)" : "none",
            border: "none",
            borderTop: activeTopPanel === "system" ? "2px solid var(--accent)" : "2px solid transparent",
            borderRight: "1px solid var(--border)",
            cursor: mobile && !showChat ? "not-allowed" : "pointer",
            color: activeTopPanel === "system" ? "var(--text)" : "var(--text-muted)",
            opacity: mobile && !showChat ? 0.45 : 1,
            fontSize: "calc(12px + var(--ui-font-size-offset, 0px))", fontWeight: 500, lineHeight: "16px", whiteSpace: "nowrap",
          }}
          onMouseEnter={(event) => {
            if (mobile && !showChat) return;
            event.currentTarget.style.color = "var(--text)";
          }}
          onMouseLeave={(event) => {
            event.currentTarget.style.color = activeTopPanel === "system" ? "var(--text)" : "var(--text-muted)";
          }}
          data-mobile-toolbar-action={mobile ? "system" : undefined}
        >
          <svg width={mobile ? 16 : 12} height={mobile ? 16 : 12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: systemPrompt ? "var(--accent)" : "var(--text-dim)", flexShrink: 0 }} aria-hidden="true">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="8" y1="13" x2="16" y2="13" />
            <line x1="8" y1="17" x2="13" y2="17" />
          </svg>
          {!mobile && <span className="top-bar-label">{translate("system.label")}</span>}
        </button>
        <button
          type="button"
          data-top-panel-button="tools"
          onClick={() => handleSystemInfoToggle("tools", mobile)}
          disabled={mobile && !showChat}
          title={translate("tools.title")}
          aria-label={translate("tools.title")}
          aria-pressed={activeTopPanel === "tools"}
          style={{
            display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
            width: mobile ? TOP_BAR_ICON_BUTTON_SIZE : undefined,
            height: "100%", padding: mobile ? 0 : "0 12px",
            background: activeTopPanel === "tools" ? "var(--bg-selected)" : "none",
            border: "none",
            borderTop: activeTopPanel === "tools" ? "2px solid var(--accent)" : "2px solid transparent",
            borderRight: "1px solid var(--border)",
            cursor: mobile && !showChat ? "not-allowed" : "pointer",
            color: activeTopPanel === "tools" ? "var(--text)" : "var(--text-muted)",
            opacity: mobile && !showChat ? 0.45 : 1,
            fontSize: "calc(12px + var(--ui-font-size-offset, 0px))", fontWeight: 500, lineHeight: "16px", whiteSpace: "nowrap",
          }}
          onMouseEnter={(event) => {
            if (mobile && !showChat) return;
            event.currentTarget.style.color = "var(--text)";
          }}
          onMouseLeave={(event) => {
            event.currentTarget.style.color = activeTopPanel === "tools" ? "var(--text)" : "var(--text-muted)";
          }}
          data-mobile-toolbar-action={mobile ? "tools" : undefined}
        >
          <svg width={mobile ? 16 : 12} height={mobile ? 16 : 12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: systemTools?.some((tool) => tool.active) ? "var(--accent)" : "var(--text-dim)", flexShrink: 0 }} aria-hidden="true">
            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z" />
          </svg>
          {!mobile && <span className="top-bar-label">{translate("tools.label")}</span>}
        </button>
      </div>
    );
  };

  const renderSessionStatsButton = (mobile: boolean) => {
    if (!mobile && (!showChat || (!sessionStats && !contextUsage))) return null;

    const tokens = sessionStats?.tokens;
    const cost = sessionStats?.cost ?? 0;
    const costText = formatCostShort(cost);

    let contextColor = "var(--text-muted)";
    let desktopContextText: string | null = null;
    let mobileContextText: string | null = null;
    if (contextUsage?.contextWindow) {
      const percent = contextUsage.percent;
      if (percent !== null && percent > 90) contextColor = "var(--danger)";
      else if (percent !== null && percent > 70) contextColor = "var(--warning)";
      desktopContextText = percent !== null
        ? `${percent.toFixed(0)}% / ${formatCompactCount(contextUsage.contextWindow)}`
        : `? / ${formatCompactCount(contextUsage.contextWindow)}`;
      mobileContextText = percent !== null ? `${percent.toFixed(0)}%` : null;
    }

    const tooltipParts: string[] = [];
    if (tokens) {
      tooltipParts.push(`${translate("session.input")}: ${tokens.input.toLocaleString(locale)}`);
      tooltipParts.push(`${translate("session.output")}: ${tokens.output.toLocaleString(locale)}`);
      tooltipParts.push(`${translate("session.cacheRead")}: ${tokens.cacheRead.toLocaleString(locale)}`);
      tooltipParts.push(`${translate("session.cacheWrite")}: ${tokens.cacheWrite.toLocaleString(locale)}`);
      if (cost > 0) tooltipParts.push(`${translate("session.cost")}: $${cost.toFixed(4)}`);
    }
    if (contextUsage?.contextWindow) {
      const percent = contextUsage.percent;
      tooltipParts.push(`${translate("session.context")}: ${percent !== null ? `${percent.toFixed(1)}%` : "?"} / ${contextUsage.contextWindow.toLocaleString(locale)}`);
    }
    const tooltip = tooltipParts.join("  |  ");
    const covered = mobile && isNarrowMobile && mobileToolbarMoreOpen;
    const hasMobileValues = Boolean(
      (tokens && (tokens.input > 0 || tokens.output > 0))
      || costText
      || mobileContextText,
    );
    // The desktop's figures in the order they stay: one that does not fit wraps out of the one
    // visible line, whole, so no number is cut into another (the row is laid out from its end).
    const figure = (order: number): React.CSSProperties => ({ display: "flex", alignItems: "center", gap: 4, height: "100%", order });

    return (
      <button
        type="button"
        data-top-panel-button="session"
        onClick={() => toggleTopPanel("session")}
        disabled={!showChat || covered}
        tabIndex={covered ? -1 : undefined}
        title={tooltip || translate("session.title")}
        aria-label={translate("session.title")}
        aria-pressed={activeTopPanel === "session"}
        aria-hidden={covered ? true : undefined}
        className={mobile ? "mobile-session-stats" : undefined}
        data-mobile-toolbar-stats={mobile ? "true" : undefined}
        style={{
          // The Debug button before it takes the free space (renderDebugButton).
          marginLeft: 0,
          display: "flex", alignItems: "center",
          ...(mobile
            ? { flex: 1, justifyContent: "flex-end", gap: 7 }
            : { flexFlow: "row-reverse wrap", alignContent: "flex-start", columnGap: 10 }),
          minWidth: 0,
          paddingLeft: mobile ? 6 : 12,
          paddingRight: mobile ? 6 : 12,
          height: "100%",
          overflow: "hidden",
          visibility: covered ? "hidden" : "visible",
          pointerEvents: covered ? "none" : "auto",
          background: activeTopPanel === "session" ? "var(--bg-selected)" : "none",
          border: "none",
          borderTop: activeTopPanel === "session" ? "2px solid var(--accent)" : "2px solid transparent",
          fontSize: "calc(11px + var(--ui-font-size-offset, 0px))", color: "var(--text-muted)",
          whiteSpace: "nowrap", cursor: showChat ? "pointer" : "default",
          fontVariantNumeric: "tabular-nums",
        }}
        onMouseEnter={(event) => {
          if (showChat && !covered) event.currentTarget.style.color = "var(--text)";
        }}
        onMouseLeave={(event) => {
          event.currentTarget.style.color = activeTopPanel === "session" ? "var(--text)" : "var(--text-muted)";
        }}
      >
        {mobile ? (
          <>
            {tokens && tokens.input > 0 && (
              <span className="mobile-session-stat-io" style={{ display: "flex", alignItems: "center", gap: 2, flexShrink: 0 }}>
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="5" y1="8.5" x2="5" y2="1.5" /><polyline points="2 4 5 1.5 8 4" />
                </svg>
                {formatCompactCount(tokens.input)}
              </span>
            )}
            {tokens && tokens.output > 0 && (
              <span className="mobile-session-stat-io" style={{ display: "flex", alignItems: "center", gap: 2, flexShrink: 0 }}>
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="5" y1="1.5" x2="5" y2="8.5" /><polyline points="2 6 5 8.5 8 6" />
                </svg>
                {formatCompactCount(tokens.output)}
              </span>
            )}
            {costText && (
              <span className="mobile-session-stat-cost" style={{ color: "var(--text)", fontWeight: 500, flexShrink: 0 }}>
                {costText}
              </span>
            )}
            {mobileContextText && (
              <span style={{ color: contextColor, flexShrink: 0 }}>
                {mobileContextText}
              </span>
            )}
            {!hasMobileValues && showChat && (
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", color: "var(--text-dim)" }}>
                {translate("session.title")}
              </span>
            )}
          </>
        ) : (
          <>
            {tokens && tokens.input > 0 && (
              <span style={figure(5)}>
                <svg width="12" height="12" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="5" y1="8.5" x2="5" y2="1.5" /><polyline points="2 4 5 1.5 8 4" />
                </svg>
                {formatCompactCount(tokens.input)}
              </span>
            )}
            {tokens && tokens.output > 0 && (
              <span style={figure(4)}>
                <svg width="12" height="12" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="5" y1="1.5" x2="5" y2="8.5" /><polyline points="2 6 5 8.5 8 6" />
                </svg>
                {formatCompactCount(tokens.output)}
              </span>
            )}
            {tokens && tokens.cacheRead > 0 && (
              <span style={figure(3)}>
                <svg width="12" height="12" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M8.5 5a3.5 3.5 0 1 1-1-2.45" /><polyline points="6.5 1.5 8.5 2.5 7.5 4.5" />
                </svg>
                {formatCompactCount(tokens.cacheRead)}
              </span>
            )}
            {costText && (
              <span style={{ ...figure(2), color: "var(--text)", fontWeight: 500 }}>
                {costText}
              </span>
            )}
            {desktopContextText && (
              <span style={{ ...figure(1), color: contextColor }}>
                <svg width="12" height="12" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M1 9 L1 5 Q1 1 5 1 Q9 1 9 5 L9 9" /><line x1="1" y1="9" x2="9" y2="9" />
                </svg>
                {desktopContextText}
              </span>
            )}
          </>
        )}
      </button>
    );
  };

  // The session's title in the bar's free space, right of the chat's actions: with the
  // sidebar hidden its row is off screen, so this is the only place the chat is named.
  // Desktop only (a phone's bar has no room to spare), and only while a session shows.
  // It grows into what the Debug button's auto margin would take. The outer span owns
  // the room and can shrink to nothing; the inner one carries the padding and the
  // ellipsis, so a bar too narrow for any text costs the cells after it nothing.
  const renderTopBarSessionTitle = () => {
    if (isMobile || sidebarOpen || !selectedSession) return null;
    const title = sessionRowTitle(selectedSession);
    return (
      <span style={{ flex: 1, minWidth: 0, alignSelf: "stretch", display: "flex", alignItems: "center", overflow: "hidden" }}>
        <span
          className="top-bar-session-title"
          title={title}
          style={{
            minWidth: 0,
            padding: "0 12px",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            fontSize: "calc(13px + var(--ui-font-size-offset, 0px))",
            fontWeight: 600,
            color: "var(--text)",
          }}
        >
          {title}
        </span>
      </span>
    );
  };

  // Icon only, right of the chat's actions; on a desktop it takes the bar's free space, so it
  // sits left of the session stats. It only opens or closes its panel: nothing is loaded here.
  const renderDebugButton = (mobile: boolean) => {
    if (!showChat) return null;
    const open = activeTopPanel === "debug";
    return (
      <button
        type="button"
        data-top-panel-button="debug"
        onClick={() => toggleTopPanel("debug", mobile)}
        title={translate("debug.title")}
        aria-label={translate("debug.title")}
        aria-pressed={open}
        style={{
          marginLeft: mobile ? 0 : "auto",
          display: "flex", alignItems: "center", justifyContent: "center",
          width: TOP_BAR_ICON_BUTTON_SIZE, height: "100%", padding: 0,
          background: open ? "var(--bg-selected)" : "none",
          border: "none",
          borderTop: open ? "2px solid var(--accent)" : "2px solid transparent",
          ...(mobile ? { borderRight: "1px solid var(--border)" } : { borderLeft: "1px solid var(--border)" }),
          color: open ? "var(--text)" : "var(--text-muted)",
          cursor: "pointer", flexShrink: 0,
        }}
        onMouseEnter={(event) => {
          event.currentTarget.style.color = "var(--text)";
        }}
        onMouseLeave={(event) => {
          event.currentTarget.style.color = open ? "var(--text)" : "var(--text-muted)";
        }}
        data-mobile-toolbar-action={mobile ? "debug" : undefined}
      >
        <svg width={mobile ? 16 : 13} height={mobile ? 16 : 13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: open ? "var(--accent)" : "var(--text-dim)", flexShrink: 0 }} aria-hidden="true">
          <path d="M8 2l1.9 1.9M16 2l-1.9 1.9M9 7.1v-1a3 3 0 0 1 6 0v1" />
          <path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6zM12 20v-9" />
          <path d="M6.5 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M21 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4" />
        </svg>
      </button>
    );
  };

  const renderMainFileToggle = (mobile: boolean) => {
    const covered = mobile && isNarrowMobile && mobileToolbarMoreOpen;
    return (
      <button
        type="button"
        onClick={handleRightPanelToggle}
        disabled={covered}
        tabIndex={covered ? -1 : undefined}
        aria-controls="file-panel"
        aria-expanded={panelVisible}
        aria-hidden={covered ? true : undefined}
        title={panelVisible ? translate("files.hidePanel") : translate("files.showPanel")}
        aria-label={panelVisible ? translate("files.hidePanel") : translate("files.showPanel")}
        data-mobile-toolbar-file={mobile ? "true" : undefined}
        style={{
          // With a chat the Debug button is right-aligned instead (renderDebugButton).
          marginLeft: !mobile && !showChat ? "auto" : 0,
          display: "flex", alignItems: "center", justifyContent: "center",
          width: TOP_BAR_ICON_BUTTON_SIZE, height: TOP_BAR_ICON_BUTTON_SIZE, padding: 0,
          visibility: covered ? "hidden" : "visible",
          pointerEvents: covered ? "none" : "auto",
          background: panelVisible ? "var(--bg-selected)" : "none",
          border: "none", borderLeft: "1px solid var(--border)",
          color: panelVisible ? "var(--text)" : "var(--text-muted)",
          cursor: "pointer", flexShrink: 0,
        }}
        onMouseEnter={(event) => { if (!covered) event.currentTarget.style.color = "var(--text)"; }}
        onMouseLeave={(event) => { event.currentTarget.style.color = panelVisible ? "var(--text)" : "var(--text-muted)"; }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" /><line x1="15" y1="3" x2="15" y2="21" />
        </svg>
      </button>
    );
  };

  const renderComposerSessionStats = () => {
    if (!showChat || (!sessionStats && !contextUsage)) return null;
    const tokens = sessionStats?.tokens;

    let contextColor = "var(--text-muted)";
    let contextText: string | null = null;
    if (contextUsage?.contextWindow) {
      const percent = contextUsage.percent;
      if (percent !== null && percent > 90) contextColor = "var(--danger)";
      else if (percent !== null && percent > 70) contextColor = "var(--warning)";
      contextText = percent !== null
        ? `${percent.toFixed(0)}% / ${formatCompactCount(contextUsage.contextWindow)}`
        : `? / ${formatCompactCount(contextUsage.contextWindow)}`;
    }
    if (!contextText) return null;

    const tooltipParts: string[] = [];
    if (tokens) {
      tooltipParts.push(`${translate("session.input")}: ${tokens.input.toLocaleString(locale)}`);
      tooltipParts.push(`${translate("session.output")}: ${tokens.output.toLocaleString(locale)}`);
      tooltipParts.push(`${translate("session.cacheRead")}: ${tokens.cacheRead.toLocaleString(locale)}`);
      tooltipParts.push(`${translate("session.cacheWrite")}: ${tokens.cacheWrite.toLocaleString(locale)}`);
    }
    if (contextUsage?.contextWindow) {
      const percent = contextUsage.percent;
      tooltipParts.push(`${translate("session.context")}: ${percent !== null ? `${percent.toFixed(1)}%` : "?"} / ${contextUsage.contextWindow.toLocaleString(locale)}`);
    }
    const active = activeTopPanel === "session";
    return (
      <button
        type="button"
        data-top-panel-button="session"
        onClick={() => toggleTopPanel("session")}
        title={tooltipParts.join("  |  ") || translate("session.title")}
        aria-label={translate("session.title")}
        aria-pressed={active}
        className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[8px] px-2 py-1 font-mono whitespace-nowrap transition-colors hover:bg-bg-hover"
        style={{
          height: 28,
          border: "none",
          background: active ? "var(--bg-selected)" : "transparent",
          fontSize: "calc(11px + var(--ui-font-size-offset, 0px))",
          lineHeight: "14px",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: contextColor }}>
          <svg width="12" height="12" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M1 9 L1 5 Q1 1 5 1 Q9 1 9 5 L9 9" /><line x1="1" y1="9" x2="9" y2="9" />
          </svg>
          {contextText}
        </span>
      </button>
    );
  };

  const renderBottomBarActions = () => {
    const hasMessages = Boolean(
      selectedSession
      && ((sessionStats?.userMessages ?? 0) > 0 || selectedSession.messageCount > 0),
    );
    const autoNameDisabled = !selectedSession || selectedSession.transient || !hasMessages || autoNameStatus.kind === "naming";
    const autoNameSuccess = autoNameStatus.kind === "success";
    const autoNameError = autoNameStatus.kind === "error";
    const autoNameLabel = autoNameStatus.kind === "naming"
      ? translate("title.generating")
      : autoNameSuccess
        ? translate("title.updated")
        : autoNameError
          ? translate("title.failed")
          : translate("title.generate");
    const autoNameTitle = !selectedSession || selectedSession.transient
      ? translate("title.unsaved")
      : !hasMessages
        ? translate("title.noMessages")
        : autoNameError
          ? autoNameStatus.message
          : translate("title.generateSession");

    const iconBtn = (
      key: string,
      props: {
        onClick: () => void;
        disabled?: boolean;
        title: string;
        ariaLabel: string;
        pressed?: boolean;
        panelKey?: TopPanel;
        activeColor?: string;
        ref?: React.Ref<HTMLButtonElement>;
        children: React.ReactNode;
      },
    ) => (
      <button
        key={key}
        ref={props.ref}
        type="button"
        data-top-panel-button={props.panelKey}
        onClick={props.onClick}
        disabled={props.disabled}
        title={props.title}
        aria-label={props.ariaLabel}
        aria-pressed={props.pressed}
        style={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 32,
          height: 28,
          padding: 0,
          border: "none",
          borderRadius: 6,
          background: props.pressed ? "var(--bg-selected)" : "transparent",
          color: props.pressed
            ? "var(--text)"
            : props.disabled
              ? "var(--text-dim)"
              : (props.activeColor ?? "var(--text-muted)"),
          opacity: props.disabled ? 0.45 : 1,
          cursor: props.disabled ? "not-allowed" : "pointer",
          flexShrink: 0,
        }}
        onMouseEnter={(event) => {
          if (props.disabled) return;
          event.currentTarget.style.background = props.pressed ? "var(--bg-selected)" : "var(--bg-hover)";
          event.currentTarget.style.color = props.activeColor ?? "var(--text)";
        }}
        onMouseLeave={(event) => {
          event.currentTarget.style.background = props.pressed ? "var(--bg-selected)" : "transparent";
          event.currentTarget.style.color = props.pressed
            ? "var(--text)"
            : props.disabled
              ? "var(--text-dim)"
              : (props.activeColor ?? "var(--text-muted)");
        }}
      >
        {props.children}
      </button>
    );

    const items: React.ReactNode[] = [
      iconBtn("history", {
        onClick: handleViewFullHistory,
        disabled: !selectedSession,
        title: selectedSession ? translate("history.full") : translate("history.unsaved"),
        ariaLabel: translate("history.full"),
        children: (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l3 2" />
          </svg>
        ),
      }),
      iconBtn("name", {
        onClick: () => { void handleAutoName(); },
        disabled: autoNameDisabled,
        title: autoNameTitle,
        ariaLabel: autoNameLabel,
        activeColor: autoNameError ? "var(--danger)" : autoNameSuccess ? "var(--accent)" : undefined,
        children: autoNameStatus.kind === "naming" ? (
          <svg className="animate-spin" width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" opacity="0.25" />
            <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        ) : autoNameSuccess ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 4 5 5L7 22l-5-5Z" /><path d="m14 5 5 5" /><path d="M6 4V2M5 3H3M19 19v3M17.5 20.5h3" />
          </svg>
        ),
      }),
      iconBtn("agents", {
        ref: agentsButtonRef,
        panelKey: "agents",
        onClick: () => toggleTopPanel("agents"),
        disabled: !activeSessionFamily,
        title: agentsButtonLabel,
        ariaLabel: agentsButtonLabel,
        pressed: activeTopPanel === "agents",
        children: (
          <>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="5" y="7" width="14" height="11" rx="2" /><path d="M9 11h.01M15 11h.01M9 15h6M12 7V4M10 4h4" />
            </svg>
            {agentsBadge && agentsBadge.count > 0 && renderAgentsBadge(agentsBadge, true)}
          </>
        ),
      }),
      ...(sessionHasBranches ? [iconBtn("branches", {
        panelKey: "branches",
        onClick: () => toggleTopPanel("branches"),
        title: translate("i18n.branches"),
        ariaLabel: translate("i18n.branches"),
        pressed: activeTopPanel === "branches",
        children: (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ color: branchTree.length > 0 ? "var(--accent)" : undefined }} aria-hidden="true">
            <line x1="6" y1="3" x2="6" y2="15" /><circle cx="18" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M18 9a9 9 0 0 1-9 9" />
          </svg>
        ),
      })] : []),
      iconBtn("system", {
        ref: systemBtnRef,
        panelKey: "system",
        onClick: () => handleSystemInfoToggle("system"),
        title: translate("system.prompt"),
        ariaLabel: translate("system.prompt"),
        pressed: activeTopPanel === "system",
        children: (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ color: systemPrompt ? "var(--accent)" : undefined }} aria-hidden="true">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="8" y1="13" x2="16" y2="13" /><line x1="8" y1="17" x2="13" y2="17" />
          </svg>
        ),
      }),
      iconBtn("tools", {
        panelKey: "tools",
        onClick: () => handleSystemInfoToggle("tools"),
        title: translate("tools.title"),
        ariaLabel: translate("tools.title"),
        pressed: activeTopPanel === "tools",
        children: (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ color: systemTools?.some((tool) => tool.active) ? "var(--accent)" : undefined }} aria-hidden="true">
            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z" />
          </svg>
        ),
      }),
      iconBtn("debug", {
        panelKey: "debug",
        onClick: () => toggleTopPanel("debug"),
        title: translate("debug.title"),
        ariaLabel: translate("debug.title"),
        pressed: activeTopPanel === "debug",
        children: (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ color: activeTopPanel === "debug" ? "var(--accent)" : undefined }} aria-hidden="true">
            <path d="M8 2l1.9 1.9M16 2l-1.9 1.9M9 7.1v-1a3 3 0 0 1 6 0v1" /><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6zM12 20v-9" /><path d="M6.5 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M21 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4" />
          </svg>
        ),
      }),
      iconBtn("sound", {
        onClick: onSoundToggle,
        title: soundEnabled ? translate("chat.disableSound") : translate("chat.enableSound"),
        ariaLabel: soundEnabled ? translate("chat.disableSound") : translate("chat.enableSound"),
        pressed: soundEnabled,
        activeColor: soundEnabled ? undefined : "var(--text-dim)",
        children: soundEnabled ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
          </svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.55 }} aria-hidden="true">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            <line x1="23" y1="9" x2="17" y2="15" />
            <line x1="17" y1="9" x2="23" y2="15" />
          </svg>
        ),
      }),
    ];

    return items.flatMap((item, index) => (
      index < items.length - 1
        ? [item, <span key={`div-${index}`} className="extension-bottom-bar-divider" aria-hidden="true" />]
        : [item]
    ));
  };

  // On a phone the minimap opens a full-screen list, next to the file panel toggle.
  const renderMinimapToggle = (mobile: boolean) => {
    if (!mobile) return null;
    const covered = isNarrowMobile && mobileToolbarMoreOpen;
    const unavailable = !showChat || !hasTurns;
    const disabled = covered || unavailable;
    return (
      <button
        type="button"
        onClick={handleMinimapToggle}
        disabled={disabled}
        tabIndex={covered ? -1 : undefined}
        aria-controls="chat-minimap-panel"
        aria-expanded={mobileMinimapOpen}
        aria-hidden={covered ? true : undefined}
        title={translate("chatMinimap.open")}
        aria-label={translate("chatMinimap.open")}
        data-mobile-toolbar-minimap="true"
        style={{
          display: "flex", alignItems: "center", justifyContent: "center",
          width: TOP_BAR_ICON_BUTTON_SIZE, height: TOP_BAR_ICON_BUTTON_SIZE, padding: 0,
          visibility: covered ? "hidden" : "visible",
          pointerEvents: covered ? "none" : "auto",
          background: mobileMinimapOpen ? "var(--bg-selected)" : "none",
          border: "none", borderLeft: "1px solid var(--border)",
          color: unavailable ? "var(--text-dim)" : mobileMinimapOpen ? "var(--text)" : "var(--text-muted)",
          opacity: unavailable ? 0.45 : 1,
          cursor: disabled ? "not-allowed" : "pointer", flexShrink: 0,
        }}
        onMouseEnter={(event) => {
          if (!disabled) event.currentTarget.style.color = "var(--text)";
        }}
        onMouseLeave={(event) => {
          event.currentTarget.style.color = unavailable ? "var(--text-dim)" : mobileMinimapOpen ? "var(--text)" : "var(--text-muted)";
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="4" cy="7" r="1" fill="currentColor" stroke="none" />
          <circle cx="4" cy="12" r="1" fill="currentColor" stroke="none" />
          <circle cx="4" cy="17" r="1" fill="currentColor" stroke="none" />
          <path d="M8 7h12M8 12h12M8 17h12" />
        </svg>
      </button>
    );
  };

  const fileViewers = mountedFileTabs.map((tab) => {
    const isActive = tab.id === viewerId;
    const activeAndOpen = (isMobile ? rightPanelOpen : !home.open) && isActive;
    const tabRevision = tab.viewerRevision ?? 0;
    return (
      <div
        key={`${fileWorkspaceGeneration}:${tab.id}:${tabRevision}`}
        data-workspace-viewer=""
        hidden={!isActive}
        style={{ width: "100%", height: "100%" }}
      >
        <FileViewer
          filePath={tab.filePath!}
          cwd={activeCwd ?? undefined}
          sourceSessionId={tab.sourceSessionId}
          gitRefreshKey={explorerRefreshKey}
          initialDisplayMode={tab.initialDisplayMode ?? (isMobile ? undefined : "source")}
          initialPage={tab.page}
          initialLines={tab.lines}
          initialState={tab.viewerState}
          watchEnabled={activeAndOpen}
          onStateChange={(viewerState) => handleFileViewerStateChange(
            fileWorkspaceGeneration,
            tab.id,
            tabRevision,
            viewerState,
          )}
          onMentionLines={activeAndOpen ? handleFileLineMention : undefined}
          onAtMention={handleAtMention}
          quoteActions={activeAndOpen ? fileQuoteActions : undefined}
          onOpenFile={(filePath, target) => handleOpenFile(
            filePath,
            getFileName(filePath),
            { sourceSessionId: tab.sourceSessionId, target },
          )}
        />
      </div>
    );
  });

  const terminalId = isMobile ? activeFileTabId : dockId;
  const terminalVisible = isMobile ? rightPanelOpen : dockVisible && (!dockRight || rightDockVisible);
  const terminals = terminalTabs.map((tab) => (
    <div key={tab.id} hidden={tab.id !== terminalId} style={{ width: "100%", height: "100%" }}>
      <TerminalPanel
        tab={tab}
        active={terminalVisible && tab.id === terminalId}
        onNew={() => handleNewTerminal(tab.cwd)}
        onRestart={() => setTerminalTabs((tabs) => tabs.map((item) => item.id === tab.id ? { ...item, closing: "restart" } : item))}
        onClosed={() => handleTerminalClosed(tab)}
        onCloseError={() => setTerminalTabs((tabs) => tabs.map((item) => item.id === tab.id ? { ...item, closing: undefined } : item))}
      />
    </div>
  ));

  const showFiles = (view: "files" | "changes" | "graph") => sidebarControlRef.current?.openDesktopFiles(view);
  const workspaceBar = !isMobile && !home.open && showChat;
  const fileActive = workspaceBar && Boolean(activeFileTab);
  const splitActive = workspaceBar && sessionSplit;
  const chatFileCovered = fileActive && !splitActive;
  const setWorkspaceSplit = (next: boolean) => {
    if (next === sessionSplit) return;
    setSessionSplit(next);
    try {
      localStorage.setItem("pi-web:session-split", String(next));
    } catch {
      // Keep the current page usable when storage is unavailable.
    }
    if (next && !workspaceFileId && workspaceTabs.length > 0) {
      setWorkspaceFileId(workspaceTabs[0].id);
    }
  };
  return (
    <OpenSessionContext.Provider value={openSessionInPage}>
    <MachineProvider>
    <div style={{
      display: "flex",
      width: "100%",
      height: "var(--app-viewport-height, 100dvh)",
      paddingLeft: "env(safe-area-inset-left)",
      paddingRight: "env(safe-area-inset-right)",
      overflow: "hidden",
      background: "var(--bg-panel)",
    }}>
      {/* Mobile overlay backdrop */}
      <div
        className="sidebar-overlay-backdrop"
        onClick={closeSidebar}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 199,
          background: "rgba(0,0,0,0.4)",
          opacity: sidebarOpen ? 1 : 0,
          pointerEvents: sidebarOpen ? "auto" : "none",
          transition: "opacity 0.25s ease",
        }}
      />

      {/* Left sidebar */}
      <div
        ref={sidebarResizer.panelRef}
        id="session-sidebar"
        inert={rightPanelFullWidth}
        className={`sidebar-container${sidebarPanelOpen ? " sidebar-open" : " sidebar-closed"}${sidebarSettled && !sidebarPanelOpen ? " sidebar-settled" : ""}${sidebarResizer.isResizing ? " sidebar-resizing" : ""}`}
        style={{
          "--sidebar-width": `${sidebarResizer.width}px`,
          background: "var(--bg-panel)",
          display: "flex",
          flexDirection: "column",
          flexShrink: 0,
          paddingTop: "env(safe-area-inset-top)",
          paddingBottom: "env(safe-area-inset-bottom)",
          zIndex: 200,
        } as React.CSSProperties}
      >
        <MachineSidebar width={sidebarResizer.width} onHome={openHome} onManage={() => openSettingsSection("machines")}>
          {sidebarContent}
        </MachineSidebar>
      </div>
      {showSessions && (
        <div
          {...sidebarResizer.separatorProps}
          inert={rightPanelFullWidth}
          aria-controls="session-sidebar"
          className={`panel-resize-handle sidebar-resize-handle${sidebarResizer.isResizing ? " is-resizing" : ""}`}
          data-resize-handle="sidebar"
          title={`${translate("layout.resizeSidebar")}: ${translate("layout.resizeHint")}`}
        />
      )}

      {/* Changing the dock is a flex-direction change. Its xterm instances
          stay mounted with the same ids, even when the chat changes. */}
      <div className={styles.workspace} data-home={home.open || undefined} data-panel-open={panelVisible || undefined} data-right-dock={rightDockVisible || undefined}>
      {/* Center: chat */}
      <div inert={rightPanelFullWidth} style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0 }}>
        {/* Top bar with sidebar toggle */}
        <div ref={topBarRef} style={{ flexShrink: 0, background: "var(--bg)" }}>
        <div className={workspaceBar ? styles.header : undefined} data-workspace-bar={workspaceBar || undefined}
          style={{ display: "flex", alignItems: "center", position: "relative", borderBottom: home.open ? undefined : "1px solid var(--border)", height: workspaceBar ? undefined : "calc(var(--top-bar-height) + env(safe-area-inset-top))", paddingTop: "env(safe-area-inset-top)" }}>
          <button
            onClick={() => {
              if (home.open && !isMobile) setHomeSidebarOpen(!showSessions);
              if (!home.open || isMobile || !sidebarOpen) handleSidebarToggle();
            }}
            title={translate(showSessions ? "sidebar.hide" : "sidebar.show")}
            aria-label={translate(showSessions ? "sidebar.hide" : "sidebar.show")}
            style={{
              display: "flex", alignItems: "center", justifyContent: "center",
              width: TOP_BAR_ICON_BUTTON_SIZE, height: TOP_BAR_ICON_BUTTON_SIZE, padding: 0,
              background: "none", border: "none", borderRight: "1px solid var(--border)",
              color: "var(--text-muted)", cursor: "pointer", flexShrink: 0,
            }}
            onMouseEnter={(e) => { e.currentTarget.style.color = "var(--text)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = "var(--text-muted)"; }}
          >
            {showSessions ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" /><line x1="9" y1="3" x2="9" y2="21" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            )}
          </button>
          {workspaceBar && (
            <>
              <button className={styles.session} type="button" aria-pressed={splitActive || !fileActive}
                onClick={() => {
                  if (splitActive) chatInputRef.current?.focus();
                  else setWorkspaceFileId(null);
                }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 4h16v12H9l-5 4z" />
                </svg>
                {translate("files.sessionTab")}
              </button>
              <div className={styles.tabs}>
                {workspaceTabs.length ? <TabBar tabs={workspaceTabs} activeTabId={workspaceFileId ?? ""}
                  onSelectTab={(id) => { setActiveTopPanel(null); setWorkspaceFileId(id); }}
                  onCloseTab={handleCloseFileTab} onReorderTab={reorderTab} />
                  : sidebarOpen && selectedSession && (
                    <span className={styles.title} dir="auto">
                      {workspaceProjectName && (
                        <>
                          <span className={styles.project}>{workspaceProjectName}</span>
                          <span className={styles.slash} aria-hidden="true">/</span>
                        </>
                      )}
                      <span className={styles.sessionName} title={sessionRowTitle(selectedSession)}>
                        {sessionRowTitle(selectedSession)}
                      </span>
                      {workspaceBranch && (
                        <span className={styles.branch} dir="ltr" title={workspaceBranch}>
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <line x1="6" y1="3" x2="6" y2="15" />
                            <circle cx="18" cy="6" r="3" />
                            <circle cx="6" cy="18" r="3" />
                            <path d="M18 9a9 9 0 0 1-9 9" />
                          </svg>
                          <span>{workspaceBranch}</span>
                        </span>
                      )}
                    </span>
                  )}
              </div>
            </>
          )}
          {home.open && <HomeToolbar onSearch={() => homeSearchRef.current?.()}
            onSettings={homeCollapsedSidebar ? () => openSettingsSection("general") : undefined} />}
          {isMobile && !home.open && (
            <div
              ref={mobileToolbarRef}
              data-mobile-toolbar="true"
              style={{
                position: "relative",
                display: "flex",
                alignItems: "stretch",
                flex: 1,
                minWidth: 0,
                height: "100%",
              }}
            >
              {isNarrowMobile && renderAgentsButton(true)}
              {isNarrowMobile && (
                <button
                  type="button"
                  onClick={handleMobileToolbarMoreToggle}
                  title={moreControlsLabel}
                  aria-label={moreControlsLabel}
                  aria-controls="mobile-toolbar-actions"
                  aria-expanded={mobileToolbarMoreOpen}
                  data-mobile-toolbar-more="true"
                  style={{
                    position: "relative",
                    zIndex: mobileToolbarMoreOpen ? 21 : undefined,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    width: TOP_BAR_ICON_BUTTON_SIZE, height: TOP_BAR_ICON_BUTTON_SIZE, padding: 0,
                    background: mobileToolbarMoreOpen ? "var(--bg-selected)" : "none",
                    border: "none", borderRight: "1px solid var(--border)",
                    color: mobileToolbarMoreOpen ? "var(--text)" : "var(--text-muted)",
                    cursor: "pointer", flexShrink: 0,
                  }}
                >
                  {mobileToolbarMoreOpen ? (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                      <line x1="5" y1="5" x2="19" y2="19" /><line x1="19" y1="5" x2="5" y2="19" />
                    </svg>
                  ) : (
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" />
                    </svg>
                  )}
                </button>
              )}
              {!isNarrowMobile && renderChatToolbarActions(true)}
              {!isNarrowMobile && renderDebugButton(true)}
              {renderSessionStatsButton(true)}
              {renderMinimapToggle(true)}
              {renderMainFileToggle(true)}
              {isNarrowMobile && mobileToolbarMoreOpen && (
                <div
                  id="mobile-toolbar-actions"
                  role="toolbar"
                  aria-label={translate("chat.moreControls")}
                  data-mobile-toolbar-actions="true"
                  style={{
                    position: "absolute",
                    top: 0,
                    right: 0,
                    bottom: 0,
                    // Right of the Agents and More buttons, which stay in place.
                    left: `calc(2 * ${TOP_BAR_ICON_BUTTON_SIZE})`,
                    zIndex: 20,
                    display: "flex",
                    alignItems: "stretch",
                    // More buttons than a 320px phone fits (the Debug button made seven): scroll, never clip.
                    overflowX: "auto",
                    overflowY: "hidden",
                    scrollbarWidth: "none",
                    background: "color-mix(in srgb, var(--bg-panel) 94%, var(--bg))",
                    boxShadow: "4px 0 18px rgba(0,0,0,0.12)",
                    backdropFilter: "blur(10px)",
                  }}
                >
                  {renderChatToolbarActions(true)}
                  {renderDebugButton(true)}
                </div>
              )}
            </div>
          )}
          {!isMobile && (
            !home.open && !chatFileCovered && <div className="top-bar-actions" style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", alignItems: "stretch" }}>
              {renderProjectTrustWarning(false)}
              {renderTopBarSessionTitle()}
            </div>
          )}
          {workspaceBar && (
            <div className={styles.layoutSwitch} role="group" data-workspace-layout="" aria-label={translate("files.splitSession")}>
              <button type="button" aria-pressed={!sessionSplit} title={translate("files.singleView")} aria-label={translate("files.singleView")}
                onClick={() => setWorkspaceSplit(false)}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                </svg>
              </button>
              <button type="button" aria-pressed={sessionSplit} title={translate("files.splitSession")} aria-label={translate("files.splitSession")}
                onClick={() => setWorkspaceSplit(true)}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <line x1="12" y1="4" x2="12" y2="20" />
                </svg>
              </button>
            </div>
          )}
          {workspaceBar && <ThemeSwitch />}
          {!isMobile && renderMainFileToggle(false)}
          {sessionHasBranches && (
            <BranchNavigator
              tree={branchTree}
              activeLeafId={branchActiveLeafId}
              labels={branchLabels}
              onLeafChange={handleBranchLeafChange}
              locked={branchSwitchLocked}
              inline
              placement={!isMobile && !home.open && !chatFileCovered && showChat ? "bottom" : "top"}
              containerRef={!isMobile && !home.open && !chatFileCovered && showChat ? bottomBarRef : topBarRef}
              open={!home.open && activeTopPanel === "branches"}
              hasSession={showChat}
            />
          )}
          {/* Top panel dropdown — shared, only one active at a time */}
          {activeTopPanel && topPanelPos && (
            <div key={activeTopPanel} className={topPanelPos.bottom !== undefined ? "motion-open-up" : "motion-open-down"} style={{
              position: "fixed",
              top: topPanelPos.top,
              bottom: topPanelPos.bottom,
              left: topPanelPos.left,
              width: topPanelPos.width,
              maxHeight: topPanelPos.maxHeight,
              overflowY: "auto",
              zIndex: 500,
              borderTop: topPanelPos.bottom !== undefined ? "1px solid var(--border)" : undefined,
              boxShadow: topPanelPos.bottom !== undefined ? "0 -10px 28px rgba(0,0,0,0.10)" : undefined,
            }}>
              {activeTopPanel === "agents" && activeSessionFamily && selectedSession && (
                <AgentSessionPanel
                  rootSession={activeSessionFamily.root}
                  subagents={activeSessionFamily.subagents}
                  selectedSessionId={selectedSession.id}
                  runningSessionIds={runningSessionIds}
                  // A pick closes the switcher, so the strip (where it shows) takes over at once.
                  onSelectSession={(session) => {
                    setActiveTopPanel(null);
                    handleSelectSession(session);
                    requestAnimationFrame(() => focusIfLost(document, agentsButtonRef.current));
                  }}
                  openSubagentTabIds={openSubagentTabIds}
                  onToggleSubagentTab={handleToggleSubagentTab}
                  onNewSideChat={() => handleNewSideChat(activeSessionFamily.root.id)}
                  onDeleteSession={(sessionId) => handleDeleteFamilyMember(sessionId, activeSessionFamily.root)}
                />
              )}
              {activeTopPanel === "system" && (
                <SystemPromptPanel
                  cwd={selectedSession?.cwd ?? effectiveNewSessionCwd}
                  loading={systemInfoLoading}
                  prompt={systemPrompt}
                  translate={translate}
                />
              )}
              {activeTopPanel === "tools" && (
                <ToolDefinitionsPanel
                  loading={systemInfoLoading}
                  tools={systemTools}
                  translate={translate}
                />
              )}
              {activeTopPanel === "session" && (
                <div className="session-info-popover" style={{
                  background: "var(--bg-panel)",
                  borderBottom: "1px solid var(--border)",
                  boxShadow: "0 10px 28px rgba(0,0,0,0.10)",
                  padding: "12px 16px",
                }}>
                  {sessionStats ? (() => {
                    const totalActiveMs = sessionStats.totalActiveMs ?? 0;
                    const ws = selectedSession;
                    // A fork links back to its origin while that session still exists.
                    const forkOriginId = ws?.relation?.kind === "fork" ? ws.relation.originSessionId : undefined;
                    const forkParent = forkOriginId ? sessionCatalog.find((s) => s.id === forkOriginId) : undefined;
                    const sessionRows: { label: string; value: string; copyField: SessionCopyField | null; onOpen?: () => void }[] = [
                       ...(sessionStats.sessionName ? [{ label: translate("session.name"), value: sessionStats.sessionName, copyField: null }] : []),
                       { label: translate("session.file"), value: sessionStats.sessionFile ?? translate("session.inMemory"), copyField: "file" as const },
                       { label: translate("session.id"), value: sessionStats.sessionId, copyField: "id" as const },
                       ...(totalActiveMs > 0 ? [{ label: translate("session.totalActive"), value: formatActiveDuration(totalActiveMs), copyField: null }] : []),
                       ...(forkParent ? [{ label: translate("session.forkedFrom"), value: sessionTitle(forkParent), copyField: null, onOpen: () => handleSelectSession(forkParent) }] : []),
                    ];
                    const projectRows = [
                      ...(ws ? [{ label: translate("session.projectDir"), value: ws.projectRoot ?? ws.cwd, copyField: "projectDir" as const }] : []),
                      ...(ws?.branch ? [{ label: translate("session.gitBranch"), value: ws.branch, copyField: "gitBranch" as const }] : []),
                      ...(ws?.isWorktree ? [{ label: translate("session.gitWorktree"), value: ws.cwd, copyField: "gitWorktree" as const }] : []),
                    ];
                    const messageRows = [
                       [translate("session.user"), sessionStats.userMessages.toLocaleString(locale)],
                       [translate("session.assistant"), sessionStats.assistantMessages.toLocaleString(locale)],
                       [translate("session.toolCalls"), sessionStats.toolCalls.toLocaleString(locale)],
                       [translate("session.toolResults"), sessionStats.toolResults.toLocaleString(locale)],
                       [translate("session.total"), sessionStats.totalMessages.toLocaleString(locale)],
                    ];
                    const tokenRows = [
                       [translate("session.input"), sessionStats.tokens.input.toLocaleString(locale)],
                       [translate("session.output"), sessionStats.tokens.output.toLocaleString(locale)],
                       ...(sessionStats.tokens.cacheRead > 0 ? [[translate("session.cacheRead"), sessionStats.tokens.cacheRead.toLocaleString(locale)]] : []),
                       ...(sessionStats.tokens.cacheWrite > 0 ? [[translate("session.cacheWrite"), sessionStats.tokens.cacheWrite.toLocaleString(locale)]] : []),
                       [translate("session.total"), sessionStats.tokens.total.toLocaleString(locale)],
                    ];
                    const ctx = contextUsage ?? sessionStats.contextUsage;
                    const extraTokenRows = [
                       ...(sessionStats.cost > 0 ? [[translate("session.cost"), `$${sessionStats.cost.toFixed(4)}`]] : []),
                       ...(ctx?.contextWindow ? [[translate("session.context"), `${ctx.percent !== null ? `${ctx.percent.toFixed(1)}%` : "?"} / ${formatCompactCount(ctx.contextWindow)}`]] : []),
                       // Cache hit rate = cache reads / (input + cache writes + cache reads) — the denominator covers all input-class tokens.
                       ...(sessionStats.tokens.cacheRead + sessionStats.tokens.cacheWrite > 0 && sessionStats.tokens.cacheRead + sessionStats.tokens.cacheWrite + sessionStats.tokens.input > 0
                         ? [[translate("session.cacheHitRate"), `${(sessionStats.tokens.cacheRead / (sessionStats.tokens.cacheRead + sessionStats.tokens.cacheWrite + sessionStats.tokens.input) * 100).toFixed(1)}%`]]
                         : []),
                    ];
                    const section = (
                      title: string,
                      sectionRows: string[][],
                      valueAlign: "left" | "right" = "left",
                      compact = false,
                    ) => (
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text)", marginBottom: 6 }}>{title}</div>
                          <div style={{
                            display: "grid",
                            gridTemplateColumns: compact ? "max-content max-content" : "auto minmax(0, 1fr)",
                            columnGap: compact ? 14 : 12,
                            rowGap: 4,
                            justifyContent: compact ? "start" : undefined,
                          }}>
                            {sectionRows.map(([label, value]) => (
                              <div key={`${title}:${label}`} style={{ display: "contents" }}>
                                <div style={{ color: "var(--text-dim)", whiteSpace: "nowrap" }}>{label}</div>
                                <div style={{
                                  color: "var(--text-muted)",
                                  minWidth: 0,
                                  overflowWrap: compact ? "normal" : "anywhere",
                                  textAlign: valueAlign,
                                  whiteSpace: valueAlign === "right" ? "nowrap" : "normal",
                                }}>{value}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    const copyTitleKey: Record<SessionCopyField, MessageKey> = {
                      file: "session.copyFile",
                      id: "session.copyId",
                      projectDir: "session.copyProjectDir",
                      gitBranch: "session.copyGitBranch",
                      gitWorktree: "session.copyGitWorktree",
                    };
                    const copyButton = (field: SessionCopyField, value: string) => {
                      const copied = copiedSessionField === field;
                      return (
                        <button
                          type="button"
                          title={copied ? translate("session.copied") : translate(copyTitleKey[field])}
                          onClick={() => handleCopySessionField(field, value)}
                          style={{
                            alignSelf: "start",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: 22,
                            height: 22,
                            marginTop: -2,
                            color: copied ? "var(--accent)" : "var(--text-dim)",
                            background: "transparent",
                            border: "1px solid var(--border)",
                            borderRadius: 4,
                            cursor: "pointer",
                            flex: "0 0 auto",
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.color = "var(--accent)";
                            e.currentTarget.style.borderColor = "var(--accent)";
                            e.currentTarget.style.background = "var(--bg-hover)";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.color = copied ? "var(--accent)" : "var(--text-dim)";
                            e.currentTarget.style.borderColor = "var(--border)";
                            e.currentTarget.style.background = "transparent";
                          }}
                        >
                          {copied ? (
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                          ) : (
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                            </svg>
                          )}
                        </button>
                      );
                    };
                    const sessionInfoSection = (
                      <div style={{ minWidth: 0 }}>
                         <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text)", marginBottom: 6 }}>{translate("session.infoSection")}</div>
                        <div style={{ display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", columnGap: 12, rowGap: 8, alignItems: "start" }}>
                          {sessionRows.map((row) => (
                            <div key={`session-info:${row.label}`} style={{ display: "contents" }}>
                              <div style={{ color: "var(--text-dim)", whiteSpace: "nowrap" }}>{row.label}</div>
                              {row.onOpen ? (
                                <button type="button" className="session-info-link" onClick={row.onOpen}>
                                  {row.value}
                                </button>
                              ) : (
                                <div style={{
                                  color: "var(--text-muted)",
                                  minWidth: 0,
                                  overflowWrap: "anywhere",
                                  wordBreak: "break-word",
                                  whiteSpace: "normal",
                                }}>{row.value}</div>
                              )}
                              <div>{row.copyField ? copyButton(row.copyField, row.value) : null}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                    const projectInfoSection = projectRows.length > 0 ? (
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text)", marginBottom: 6 }}>{translate("session.projectSection")}</div>
                        <div style={{ display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", columnGap: 12, rowGap: 8, alignItems: "start" }}>
                          {projectRows.map((row) => (
                            <div key={`project-info:${row.label}`} style={{ display: "contents" }}>
                              <div style={{ color: "var(--text-dim)", whiteSpace: "nowrap" }}>{row.label}</div>
                              <div style={{
                                color: "var(--text-muted)",
                                minWidth: 0,
                                overflowWrap: "anywhere",
                                wordBreak: "break-word",
                                whiteSpace: "normal",
                              }}>{row.value}</div>
                              <div>{row.copyField ? copyButton(row.copyField, row.value) : null}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null;

                    return (
                      <div style={{
                        display: "grid",
                        gridTemplateColumns: isMobile
                          ? "1fr"
                          : "minmax(360px, 1.7fr) minmax(140px, 0.55fr) minmax(190px, 0.75fr)",
                        gap: isMobile ? 16 : 24,
                        fontSize: 12,
                        lineHeight: 1.5,
                        fontFamily: "var(--font-mono)",
                      }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: isMobile ? 16 : 20 }}>
                          {sessionInfoSection}
                          {projectInfoSection}
                        </div>
                         {section(translate("session.messages"), messageRows)}
                         {section(translate("session.tokens"), [...tokenRows, ...extraTokenRows], "right", true)}
                      </div>
                    );
                  })() : (
                    <div style={{ fontSize: 12, color: "var(--text-muted)", fontStyle: "italic" }}>
                       {translate("session.load")}
                    </div>
                  )}
                </div>
              )}
              {activeTopPanel === "debug" && (
                <DebugPanelBoundary fallback={translate("debug.failed")}>
                  <DebugPanel
                    readerRef={debugSnapshotReaderRef}
                    selectedSessionId={selectedSession?.id ?? null}
                    sessions={sessionsWithSelection}
                  />
                </DebugPanelBoundary>
              )}
            </div>
          )}

        </div>
        {!home.open && !chatFileCovered && agentStripMembers && activeSessionFamily && selectedSession && (
          // Hidden, not removed, under the open switcher: a press outside closes that on pointerdown,
          // and a strip coming back into the layout then moved the chat away from under the press.
          <div ref={agentStripRef} style={{ visibility: activeTopPanel === "agents" ? "hidden" : undefined }}>
            <AgentMiniStrip
              rootSession={activeSessionFamily.root}
              members={agentStripMembers}
              selectedSessionId={selectedSession.id}
              runningSessionIds={runningSessionIds}
              onSelectSession={handleSelectSession}
              locked={agentStripLocked}
              onToggleLock={handleToggleAgentStripLock}
            />
          </div>
        )}
        {isMobile && !home.open && renderProjectTrustWarning(true)}
        </div>

        {/* Chat content */}
        <div style={{ flex: 1, overflow: "hidden", position: "relative" }}>
          <HomeSurface open={home.open} catalog={home.catalog} freshCwd={selectedSession ? null : effectiveNewSessionCwd}
            onOpenSession={openSessionInPage} onNewSession={startNewSessionHere}
            onPickFolder={(opener, onPicked) => sidebarControlRef.current?.openFolderForNewSession(onPicked, opener)}
            searchRef={homeSearchRef} onSearch={openHomeSearch}
            onPinProject={(request) => sidebarControlRef.current?.pinHomeProject(request) ?? Promise.resolve(false)}
            onAllProjects={() => {
              setHomeSidebarOpen(true);
              if (!sidebarOpen) handleSidebarToggle();
            }}
            onReturn={closeHome}>
          <div className={styles.splitContainer} data-session-split={splitActive ? "true" : undefined}>
          <div className={styles.chatPane}>
          {showChat ? (
            <ChatWindow
              key={sessionKey}
              workspaceFile={isMobile || splitActive ? undefined : fileViewers}
              fileActive={chatFileCovered}
              activeFileName={chatFileCovered ? activeFileTab?.label : undefined}
              terminalOpen={terminalVisible}
              onToggleTerminal={isMobile || !chatCwd ? undefined : () => {
                closeHome();
                if (terminalVisible) setDockId(null);
                else handleOpenTerminal(chatCwd);
              }}
              onStartPrompt={home.open ? () => { setWorkspaceFileId(null); closeHome(); } : undefined}
              session={selectedSession}
              searchTarget={searchTarget?.sessionId === selectedSession?.id ? searchTarget : null}
              onSearchTargetHandled={handleSearchTargetHandled}
              initialScrollPosition={selectedSession ? sessionScrollPositionsRef.current.get(selectedSession.id) ?? null : null}
              onScrollPositionChange={handleSessionScrollPositionChange}
              sessionRunning={Boolean(selectedSession && runningSessionIds.has(selectedSession.id))}
              newSessionCwd={effectiveNewSessionCwd}
              newSessionDraftKey={newSessionDraftKey}
              projectKey={chatProjectKey}
              newSessionContextBar={newSessionContextBar}
              initialNewSessionChoices={selectedSession === null ? carriedNewSessionChoices : null}
              onNewSessionChoicesChange={handleNewSessionChoicesChange}
              onAgentEnd={handleAgentEnd}
              onSessionEnded={handleSessionEnded}
              onToolEnd={handleToolEnd}
              onAttentionNeeded={handleAttentionNeeded}
              onSessionCreated={handleSessionCreated}
              onSessionForked={handleSessionForked}
              onSideSession={handleSideSession}
              mobileMinimapOpen={mobileMinimapOpen}
              onMobileMinimapClose={closeMobileMinimap}
              modelsRefreshKey={modelsRefreshKey}
              chatInputRef={chatInputRef}
              onToolbarFeed={handleToolbarFeed}
              onLongLivedUiFeed={setLongLivedUiFeed}
              onSessionStatsPanelOpen={openSessionStatsPanel}
              sessionStatsSlot={!isMobile && !home.open && !chatFileCovered && showChat ? renderComposerSessionStats() : undefined}
              bottomBarLeading={!isMobile && !home.open && !chatFileCovered && showChat ? renderBottomBarActions() : undefined}
              bottomBarRef={bottomBarRef}
              onOpenSettings={openSettingsSection}
              onOpenFile={handleOpenLinkedFile}
              onFilesUploaded={handleExplorerRefresh}
              onOpenSubagent={handleOpenSubagentTab}
              quoteSelectionEnabled={quoteSelectionEnabled}
              soundEnabled={soundEnabled}
              onSoundToggle={onSoundToggle}
              playDoneSound={playDoneSound}
              unlockAudio={unlockAudio}
              holdAudio={holdAudio}
            />
          ) : initialCwdStatus === "validating" ? (
            <div
              role="status"
              style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, padding: 24, color: "var(--text-muted)", textAlign: "center" }}
            >
               <div style={{ fontSize: 14, color: "var(--text)" }}>{translate("workspace.opening")}</div>
              <div style={{ maxWidth: "min(720px, 100%)", overflowWrap: "anywhere", fontFamily: "var(--font-mono)", fontSize: 12 }}>
                {initialNavigation.requestedCwd}
              </div>
            </div>
          ) : initialCwdStatus === "error" ? (
            <div
              role="alert"
              style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, padding: 24, color: "var(--text-muted)", textAlign: "center" }}
            >
               <div style={{ fontSize: 14, color: "var(--danger)" }}>{translate("workspace.unable")}</div>
              <div style={{ maxWidth: "min(720px, 100%)", overflowWrap: "anywhere", fontFamily: "var(--font-mono)", fontSize: 12 }}>
                {initialNavigation.requestedCwd}
              </div>
              <div style={{ maxWidth: 720, fontSize: 12 }}>{initialCwdError}</div>
              {/* A way out without the sidebar (closed at phone width): as
                  for a linked session that is gone, the project the sidebar
                  adopts next opens a fresh composer (#1879). */}
              <button
                type="button"
                onClick={() => {
                  if (initialNavigation.requestedCwd) forgetRequestedCwd(initialNavigation.requestedCwd, router);
                  skipWorkspaceRestoreRef.current = true;
                  setInitialNavigation((navigation) => ({ ...navigation, requestedCwd: null }));
                  setInitialCwdError(null);
                  setInitialCwdStatus("idle");
                }}
                style={{
                  marginTop: 4,
                  padding: "6px 12px",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  background: "transparent",
                  color: "var(--text)",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                {translate("workspace.startNewSession")}
              </button>
            </div>
          ) : showPlaceholder ? (
            activeCwd ? (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-muted)", fontSize: 15 }}>
                 {translate("workspace.selectSession")}
              </div>
            ) : (
              <div className="project-onboarding-page">
                <GetStarted
                  project={{
                    kind: "choose",
                    onStarterProject: handleStarterProject,
                    onEmptyProject: handleEmptyProject,
                    onOpenFolder: handleOpenFolderProject,
                  }}
                  model={noModelsAvailable ? "pending" : "hidden"}
                />
              </div>
            )
          ) : null}
          </div>
          {splitActive && (
            <div className={styles.filePane}>
              {activeFileTab ? fileViewers : (
                <div className={styles.filePaneEmpty}>
                  <span>{translate("files.noneOpen")}</span>
                </div>
              )}
            </div>
          )}
          </div>
          </HomeSurface>
        </div>
      </div>
      {!isMobile && terminalTabs.length > 0 && (
        <section className={styles.dock} hidden={!terminalVisible} aria-label={translate("terminal.title")} data-terminal-dock={dockRight ? "right" : "bottom"}>
          <div className={styles.dockBar}>
            {dockRight && <>
              <button type="button" onClick={() => showFiles("files")}>{translate("sidebar.tabFiles")}</button>
              <button type="button" onClick={() => showFiles("changes")}>{translate("files.tabChanges")}</button>
              <button type="button" onClick={() => showFiles("graph")}>{translate("files.tabGraph")}</button>
            </>}
            <div className={styles.tabs}>
              <TabBar tabs={dockTabs} activeTabId={dockId ?? ""} onSelectTab={setDockId}
                onCloseTab={handleCloseFileTab} onReorderTab={reorderTab} />
            </div>
            <button type="button" title={translate(dockRight ? "terminal.dockBottom" : "terminal.dockRight")}
              aria-label={translate(dockRight ? "terminal.dockBottom" : "terminal.dockRight")}
              onClick={() => { setRightPanelOpen(false); setDockRight(!dockRight); }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <path d={dockRight ? "M3 15h18" : "M15 3v18"} />
              </svg>
            </button>
            <button type="button" aria-label={translate("terminal.hide")} title={translate("terminal.hide")} onClick={() => setDockId(null)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M5 12h14" />
              </svg>
            </button>
          </div>
          <div className={styles.terminalBody}>{terminals}</div>
        </section>
      )}
      </div>

      <div
        aria-hidden="true"
        className={`right-panel-overlay-backdrop${panelVisible ? " is-open" : ""}`}
        onClick={closeRightPanel}
      />
      {panelVisible && (
        <div
          {...rightPanelResizer.separatorProps}
          inert={rightPanelFullWidth}
          aria-controls="file-panel"
          className={`panel-resize-handle right-panel-resize-handle${rightPanelResizer.isResizing ? " is-resizing" : ""}`}
          data-resize-handle="right-panel"
          title={`${translate("layout.resizeFilePanel")}: ${translate("layout.resizeHint")}`}
        />
      )}

      {/* Keep the explorer mounted across chat, Git, and tool switches. */}
      <div
        ref={rightPanelResizer.panelRef}
        id="file-panel"
        inert={!panelVisible}
        className={`right-panel-container${panelVisible ? " right-panel-open" : " right-panel-closed"}${rightPanelFullWidth ? " right-panel-full-width" : ""}${rightPanelResizer.isResizing ? " right-panel-resizing" : ""}`}
        style={{
          "--right-panel-width": `${rightPanelResizer.width}px`,
          display: "flex",
          flexDirection: "column",
          borderLeft: "1px solid var(--border)",
          background: "var(--bg)",
        } as React.CSSProperties}
      >
        {!isMobile && (
          <div data-desktop-files="" className={styles.explorer} ref={setFilesHost} hidden={!filesVisible} />
        )}
        {/* Existing side chats and extension tabs remain reachable while the tree is open. */}
        <div style={{
          display: isMobile || panelTabs.length ? "flex" : "none",
          order: filesVisible ? 1 : 0,
          alignItems: "center",
          flexShrink: 0,
          height: "calc(var(--top-bar-height) + env(safe-area-inset-top))",
          paddingTop: "env(safe-area-inset-top)",
          background: "var(--bg-panel)",
          borderBottom: "1px solid var(--border)",
        }}>
          <div style={{ flex: 1, overflow: "hidden" }}>
            <TabBar
              tabs={panelTabs}
              activeTabId={activeFileTabId ?? ""}
              onSelectTab={(id) => { setActiveFileTabId(id); setRightPanelOpen(true); }}
              onCloseTab={handleCloseFileTab}
              onReorderTab={reorderTab}
            />
          </div>
          <button
            type="button"
            className="right-panel-header-button file-panel-expand-button"
            onClick={handleRightPanelExpandToggle}
            aria-controls="file-panel"
            aria-pressed={rightPanelFullWidth}
            title={translate(rightPanelFullWidth ? "files.restorePanelWidth" : "files.expandPanel")}
            aria-label={translate(rightPanelFullWidth ? "files.restorePanelWidth" : "files.expandPanel")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={rightPanelFullWidth
                ? "M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6M3 3l6 6m12-6-6 6M3 21l6-6m12 6-6-6"
                : "M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M3 3l6 6m12-6-6 6M3 21l6-6m12 6-6-6"} />
            </svg>
          </button>
          <button
            type="button"
            onClick={closeRightPanel}
            aria-controls="file-panel"
            aria-expanded={rightPanelOpen}
            title={translate("files.hidePanel")}
            aria-label={translate("files.hidePanel")}
            className="right-panel-header-button"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="2" /><line x1="15" y1="3" x2="15" y2="21" />
            </svg>
          </button>
        </div>

        {/* Keep up to 3 recent file viewers mounted (hidden when inactive) so switching
            tabs is instant and preserves iframe state; inactive tabs disable file watches
            and global selection/keyboard listeners. */}
        <div hidden={!isMobile && !rightPanelOpen} style={{ flex: 1, minHeight: 0, overflow: "hidden", paddingBottom: "env(safe-area-inset-bottom)" }}>
          {isMobile && fileViewers}
          {!activeFileTab?.filePath && !terminalTabs.some((tab) => tab.id === activeFileTabId) && !activeAgentTab && !activeLongLivedTab && (
            <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-dim)", fontSize: 12 }}>
               {translate("files.noneOpen")}
            </div>
          )}
          {isMobile && terminals}
          {activeLongLivedTab && longLivedUiFeed && (
            <LongLivedUiTab key={activeLongLivedTab.id} feed={longLivedUiFeed} requestId={activeLongLivedTab.requestId} />
          )}
          {activeAgentTab && (
            <SessionChatPanel
              key={activeAgentTab.sessionId}
              sessionId={activeAgentTab.sessionId}
              onSessionEnded={handleSessionEnded}
              running={runningSessionIds.has(activeAgentTab.sessionId)}
              initialPrompt={sideChatPrompts[activeAgentTab.sessionId]}
              onInitialPromptConsumed={() => setSideChatPrompts((prev) => {
                if (!(activeAgentTab.sessionId in prev)) return prev;
                const next = { ...prev };
                delete next[activeAgentTab.sessionId];
                return next;
              })}
              modelsRefreshKey={modelsRefreshKey}
              quoteSelectionEnabled={quoteSelectionEnabled}
              onOpenFile={handleOpenLinkedFile}
              onOpenSubagent={handleOpenSubagentTab}
              onSessionForked={(newSessionId, session) => {
                if (isMobile) setRightPanelOpen(false);
                handleSessionForked(newSessionId, session);
              }}
              onOpenSettings={openSettingsSection}
              onToolEnd={handleToolEnd}
              onFilesUploaded={handleExplorerRefresh}
              soundEnabled={soundEnabled}
              onSoundToggle={onSoundToggle}
              playDoneSound={playDoneSound}
              unlockAudio={unlockAudio}
              holdAudio={holdAudio}
            />
          )}
        </div>
      </div>
    </div>
    {settingsSection && (
      <SettingsPanel
        cwd={projectTrustCwd}
        sessionId={selectedSession?.id ?? null}
        initialSection={settingsSection}
        modelsTarget={settingsModelsTarget}
        openAtHome={settingsOpenAtHome}
        quoteSelectionEnabled={quoteSelectionEnabled}
        onQuoteSelectionChange={handleQuoteSelectionChange}
        onClose={() => {
          setSettingsSection(null);
          setSettingsModelsTarget(null);
          setModelsRefreshKey((key) => key + 1);
        }}
        onSessionReloaded={() => setSessionKey((key) => key + 1)}
        projectTrust={projectTrust}
        onOpenTrustDialog={openProjectTrustDialog}
        onProjectTrustChanged={handleProjectTrustChanged}
      />
    )}
    {/* After Settings, so it opens above it (z-index 1100 over 1000) when Settings › MCP asks for it. */}
    {projectTrustDialogOpen && projectTrustCwd && (
      <ProjectTrustDialog
        cwd={projectTrustCwd}
        busy={projectTrustBusy}
        error={projectTrustError}
        onCancel={() => {
          if (!projectTrustBusy) setProjectTrustDialogOpen(false);
        }}
        onConfirm={() => void handleTrustProject()}
        onStatus={setProjectTrust}
      />
    )}
    </MachineProvider>
    </OpenSessionContext.Provider>
  );
}

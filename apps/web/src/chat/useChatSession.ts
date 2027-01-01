import { isHiddenRelation } from "@pi-web-desktop/contracts/session-family";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SessionTreeNode } from "@pi-web-desktop/session-content/types";
import { createChatToolbarFeed } from "@web/chat/chat-toolbar-feed";
import type { EntryLabels } from "@pi-web-desktop/session-content/entry-labels";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { useAgentSession } from "@web/sessions/useAgentSession";
import type { AgentEndInfo } from "@web/sessions/session-types";
import { useTranscriptScroll, type TranscriptScroll } from "@web/chat/transcript/useTranscriptScroll";
import { selectHasStreamingContent, selectIsStreaming, useStreamingSelector } from "@web/sessions/stream/useStreamingSelector";
import { useIsMobile } from "@/hooks/useIsMobile";
import type { DebugClientSession } from "@pi-web-desktop/contracts/debug-types";
import type { ToolEntry } from "@pi-web-desktop/contracts/tool-presets";
import type { ChatScrollPosition } from "@web/chat/transcript/chat-scroll-position";
import { claimDoneChime, DONE_CHIME_SAME_EVENT_MS } from "@web/platform/done-chime";
import type { Props } from "./chat-types";

/** Whether this page has already put the caret in the main composer once (#1973). */
let composerFocusedOnPageLoad = false;

export function useChatSession(props: Props) {
  const {
    session, searchTarget, initialScrollPosition, sessionRunning, newSessionCwd, newSessionDraftKey,
    projectKey, initialNewSessionChoices, onNewSessionChoicesChange, onAgentEnd, onSessionEnded, onToolEnd,
    onAttentionNeeded, onSessionCreated, onSessionForked, panel = false, onSideSession, modelsRefreshKey,
    chatInputRef, onToolbarFeed, onSessionStatsPanelOpen, onOpenSettings, soundEnabled = true,
    playDoneSound = () => {},
  } = props;

  const { t } = useI18n();
  const isMobile = useIsMobile();
  const completionNotificationsEnabled = !isHiddenRelation(session?.relation);

  // A page load puts the caret in the main composer once it renders, as pi's TUI editor has
  // the keys from the start (#1973). Once per page: a session opened later from the sidebar
  // leaves focus where it was, and a new session focuses its own composer (#1313). Not on a
  // phone or tablet, whose keyboard would cover the page, nor over focus already moved.
  useEffect(() => {
    if (panel || composerFocusedOnPageLoad || !chatInputRef?.current) return;
    composerFocusedOnPageLoad = true;
    if (isMobile || window.matchMedia?.("(pointer: coarse)").matches) return;
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body) return;
      chatInputRef.current?.focus();
    });
  });

  // Wrap onAgentEnd to play the completion sound. This is more reliable than
  // wrapping handleAgentEventRef because useAgentSession overwrites that ref
  // on every render (it syncs the latest callback), which would blow away an
  // externally-installed wrapper after the first re-render.
  const playDoneSoundRef = useRef(playDoneSound);
  playDoneSoundRef.current = playDoneSound;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const extensionDialogShownRef = useRef(false);
  const wrappedOnAgentEnd = useCallback((end: AgentEndInfo) => {
    // A run someone stopped did not finish anything, and one whose subagents still work did not finish the task.
    if (completionNotificationsEnabled && soundEnabledRef.current && !end.aborted && !end.subagentsActive) {
      // Another page showing this session got the same agent_end (#1688).
      const sid = sessionIdRef.current ?? session?.id;
      if (!sid || claimDoneChime([sid], Date.now() - DONE_CHIME_SAME_EVENT_MS)) playDoneSoundRef.current();
    }
    onAgentEnd?.(end);
  // sessionIdRef is useAgentSession's ref, declared below: a dependency would read it before then.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completionNotificationsEnabled, onAgentEnd, session?.id]);

  const initialScrollPositionRef = useRef(searchTarget ? null : initialScrollPosition ?? null);
  const [pendingScrollRestore, setPendingScrollRestore] = useState<Extract<ChatScrollPosition, { atBottom: false }> | null>(() => {
    const position = initialScrollPositionRef.current;
    return position && !position.atBottom ? position : null;
  });
  const [restoreAnchorReady, setRestoreAnchorReady] = useState(false);
  // The session hook runs before the transcript's scroll (which reads its messages), so it
  // reaches the scroll through this ref: both calls come from events, after the first commit.
  const transcriptScrollRef = useRef<TranscriptScroll | null>(null);
  const anchorSentPrompt = useCallback(() => transcriptScrollRef.current?.anchorPrompt(), []);
  const followStreamOutput = useCallback(() => transcriptScrollRef.current?.followLiveOutput(), []);
  const isReadingHistory = useCallback(() => transcriptScrollRef.current?.isReadingHistory() ?? false, []);
  // The page's toolbar reads this chat through one feed (apps/web/src/chat/chat-toolbar-feed.ts): the session
  // hook's reports go into it, and AppShell subscribes to it.
  const [toolbarFeed] = useState(createChatToolbarFeed);
  const [toolbarReports] = useState(() => ({
    onBranchDataChange: (tree: SessionTreeNode[], activeLeafId: string | null, onLeafChange: (leafId: string | null) => void, locked: boolean, labels: EntryLabels | undefined) => {
      toolbarFeed.setActions({ changeLeaf: onLeafChange });
      toolbarFeed.set({ branchTree: tree, branchActiveLeafId: activeLeafId, branchSwitchLocked: locked, branchLabels: labels });
    },
    onSystemPromptChange: (prompt: string | null) => toolbarFeed.set({ systemPrompt: prompt }),
    onSystemToolsChange: (tools: ToolEntry[] | null) => toolbarFeed.set({ systemTools: tools }),
    onSystemInfoLoaderChange: (loader: (() => Promise<void>) | null) => toolbarFeed.setActions({ loadSystemInfo: loader ?? undefined }),
    onDebugSnapshotReaderChange: (reader: (() => DebugClientSession) | null) => toolbarFeed.setActions({ readDebugSnapshot: reader ?? undefined }),
  }));
  useEffect(() => {
    if (!onToolbarFeed) return;
    onToolbarFeed(toolbarFeed);
    return () => onToolbarFeed(null);
  }, [toolbarFeed, onToolbarFeed]);

  const agent = useAgentSession({
    session, sessionRunning, newSessionCwd, newSessionDraftKey, projectKey, initialNewSessionChoices, onNewSessionChoicesChange, onAgentEnd: wrappedOnAgentEnd, onSessionEnded, onToolEnd, onAttentionNeeded, onSessionCreated, onSessionForked, onSideSession,
    modelsRefreshKey, chatInputRef, onSessionStatsPanelOpen, onOpenSettings, t,
    ...toolbarReports,
    onPromptSent: anchorSentPrompt,
    onStreamOutput: followStreamOutput,
    isReadingHistory,
  });
  const {
    runtime: { sessionIdRef, agentRunning, agentRunningRef, bashRunning },
    history: { messages, loading },
    stream: { streamingStore },
  } = agent;
  const transcriptScroll = useTranscriptScroll({
    messageCount: messages.length,
    loading,
    agentRunning,
    agentRunningRef,
    deferInitialScroll: Boolean(pendingScrollRestore),
  });
  const {
    scrollContainerRef, lastUserMsgRef, showScrollToBottom, promptAnchorActive,
    scrollToBottom, scrollToLatest, scrollByPage, scrollToMessage, scrollUserMsgToTop,
  } = transcriptScroll;
  useLayoutEffect(() => {
    transcriptScrollRef.current = transcriptScroll;
  });
  // Only whether a reply is streaming and has content yet: the chunks themselves
  // re-render StreamingReply alone.
  const isStreaming = useStreamingSelector(streamingStore, selectIsStreaming);
  const hasStreamingContent = useStreamingSelector(streamingStore, selectHasStreamingContent);
  const getStreamingMessage = useCallback(() => streamingStore.getState().streamingMessage, [streamingStore]);
  const sessionBusy = agentRunning || bashRunning;

  return {
    agent, completionNotificationsEnabled, playDoneSoundRef, extensionDialogShownRef, sessionBusy,
    pendingScrollRestore, setPendingScrollRestore, restoreAnchorReady, setRestoreAnchorReady,
    scrollContainerRef, scrollToBottom, scrollToMessage, toolbarFeed, t, isStreaming, isMobile, lastUserMsgRef,
    promptAnchorActive, scrollUserMsgToTop, hasStreamingContent, scrollByPage, showScrollToBottom,
    scrollToLatest, getStreamingMessage,
  };
}

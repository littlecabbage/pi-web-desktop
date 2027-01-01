import { useState, useCallback, useRef, useEffect, useMemo, useSyncExternalStore, type RefObject } from "react";
import { EMPTY_CHAT_TOOLBAR_STATE, type ChatToolbarFeed } from "@web/chat/chat-toolbar-feed";
import { hasSessionBranches } from "@web/chat/navigation/BranchNavigator";
import { copyText } from "@web/platform/clipboard";
import { startPageVisibilityTracking } from "@web/platform/page-debug";
import type { DebugClientSession } from "@pi-web-desktop/contracts/debug-types";
import type { ChatInputHandle } from "@web/chat/composer/composer-types";
import type { useNavigationState } from "../navigation/useNavigationState";

export type SessionCopyField = "file" | "id" | "projectDir" | "gitBranch" | "gitWorktree";

/** No toolbar feed to watch (no chat shown, or another session's): its state is the empty one. */
const subscribeToNothing = () => () => {};

export function useToolbarFeed(navigation: ReturnType<typeof useNavigationState>) {
  const { sessionKey } = navigation;

  const chatInputRef = useRef<ChatInputHandle | null>(null);
  // `/side <prompt>`: the text that seeds the side chat's composer, until its panel consumes it.
  const [sideChatPrompts, setSideChatPrompts] = useState<Record<string, string>>({});
  const topBarRef = useRef<HTMLDivElement>(null);
  const bottomBarRef = useRef<HTMLDivElement>(null);
  const agentStripRef = useRef<HTMLDivElement>(null);
  const mobileToolbarRef = useRef<HTMLDivElement>(null);
  // The main chat's side of the toolbar (apps/web/src/chat/chat-toolbar-feed.ts): branches, system prompt and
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

  const [copiedSessionField, setCopiedSessionField] = useState<SessionCopyField | null>(null);
  const sessionCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleCopySessionField = useCallback((field: SessionCopyField, value: string) => {
    // A refused copy is silent: no "Copied", and the rejection is handled
    // so it never surfaces as an unhandled one (apps/web/src/platform/clipboard.ts).
    void copyText(value).then(() => {
      if (sessionCopyTimerRef.current) clearTimeout(sessionCopyTimerRef.current);
      setCopiedSessionField(field);
      sessionCopyTimerRef.current = setTimeout(() => setCopiedSessionField(null), 1400);
    }, () => {});
  }, []);

  useEffect(() => {
    return () => {
      if (sessionCopyTimerRef.current) clearTimeout(sessionCopyTimerRef.current);
    };
  }, []);

  return {
    topBarRef, bottomBarRef, toolbarFeedRef, sessionHasBranches, agentStripRef, mobileToolbarRef, chatInputRef,
    setSideChatPrompts, sessionStats, branchTree, systemPrompt, systemTools, systemBtnRef, contextUsage,
    hasTurns, sideChatPrompts, handleToolbarFeed, branchActiveLeafId, branchLabels, branchSwitchLocked,
    systemInfoLoading, handleBranchLeafChange, debugSnapshotReaderRef, copiedSessionField,
    handleCopySessionField,
  };
}

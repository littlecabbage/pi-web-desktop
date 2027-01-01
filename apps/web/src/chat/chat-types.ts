import type { ReactNode } from "react";
import type { BlockingExtensionUiRequest, SessionInfo } from "@pi-web-desktop/session-content/types";
import type { FileLinkTarget } from "@web/content/file-links/file-links";
import type { ChatInputHandle } from "./composer/composer-types";
import type { LongLivedUiFeed } from "@web/chat/extensions/long-lived-ui-feed";
import type { ChatToolbarFeed } from "@web/chat/chat-toolbar-feed";
import type { AgentEndInfo } from "@web/sessions/session-types";
import type { NewSessionChoices } from "@web/sessions/useSessionModels";
import type { ModelsSettingsTarget, SettingsSection } from "@pi-web-desktop/component-sdk/settings-navigation";
import type { ChatScrollPosition } from "@web/chat/transcript/chat-scroll-position";

export interface ChatTarget {
  session: SessionInfo | null;
  searchTarget?: { sessionId: string; entryId: string; blockIndex?: number } | null;
  onSearchTargetHandled?: (target: { sessionId: string; entryId: string }) => void;
  initialScrollPosition?: ChatScrollPosition | null;
  onScrollPositionChange?: (sessionId: string, position: ChatScrollPosition) => void;
  sessionRunning?: boolean;
}

export interface ChatNewSession {
  newSessionCwd: string | null;
  newSessionDraftKey: string | null;
  /** The chat's project (`workspaceKeyOf`), which a tool preset pick is remembered for. */
  projectKey?: string | null;
  /** Shown above the composer while a fresh composer is still empty: where its session starts. */
  newSessionContextBar?: ReactNode;
  onStartPrompt?: () => void;
  /** A fresh composer's model and reasoning picks, carried from the composer it replaces. */
  initialNewSessionChoices?: NewSessionChoices | null;
  onNewSessionChoicesChange?: (choices: NewSessionChoices) => void;
}

export interface ChatEvents {
  onAgentEnd?: (end: AgentEndInfo) => void;
  onSessionEnded?: (sessionId: string) => void;
  onToolEnd?: (toolName: string) => void;
  onAttentionNeeded?: (request: BlockingExtensionUiRequest) => void;
  onSessionCreated?: (session: SessionInfo, sourceDraftKey: string) => void;
  onSessionForked?: (newSessionId: string, session?: SessionInfo) => void;
}

export interface ChatPanels {
  /** A subagent's or side chat's tab beside the main chat: the page's global shortcuts stay with the main chat. */
  panel?: boolean;
  /** The phone minimap is open from the top bar. */
  mobileMinimapOpen?: boolean;
  onMobileMinimapClose?: () => void;
  /** `/side`: a side chat was forked from this session; open its tab. */
  onSideSession?: (session: SessionInfo, prompt: string | null) => void;
  modelsRefreshKey?: number;
  chatInputRef?: React.RefObject<ChatInputHandle | null>;
}

export interface ChatToolbar {
  /**
   * The main chat's side of the page's toolbar (branches, system prompt and tools, session info
   * and usage, the debug panel's reader); null once this chat unmounts.
   */
  onToolbarFeed?: (feed: ChatToolbarFeed | null) => void;
  /**
   * The main chat's long-lived custom UIs (a game a command opened), for the right panel's tabs;
   * null once this chat unmounts. A panel chat keeps its own in the floating extension panel.
   */
  onLongLivedUiFeed?: (feed: LongLivedUiFeed | null) => void;
  onSessionStatsPanelOpen?: () => void;
  /** Compact session stats trigger placed inside the desktop composer toolbar. */
  sessionStatsSlot?: React.ReactNode;
  /** Desktop toolbar controls rendered on the left side of the bottom status shelf. */
  bottomBarLeading?: React.ReactNode;
  /** Ref for the bottom status shelf so upward-opening panels anchor to it. */
  bottomBarRef?: React.Ref<HTMLDivElement>;
}

export interface ChatWorkspace {
  /** Opens Settings on a section: a bare `/mcp` that pi's built-in MCP extension owns opens Settings › MCP. */
  onOpenSettings?: (section: SettingsSection, modelsTarget?: ModelsSettingsTarget) => void;
  onOpenFile?: (filePath: string, target?: FileLinkTarget) => void;
  /** The desktop workspace keeps the same composer under its conversation and files. */
  workspaceFile?: ReactNode;
  fileActive?: boolean;
  activeFileName?: string;
  onToggleTerminal?: () => void;
  terminalOpen?: boolean;
  /** Files dropped onto the chat were written into the working directory. */
  onFilesUploaded?: () => void;
  onOpenSubagent?: (sessionId: string, label: string) => void;
  quoteSelectionEnabled?: boolean;
}

interface ChatInitialPrompt {
  initialPrompt?: string;
  onInitialPromptConsumed?: () => void;
}

export interface ChatSound {
  /** Completion sound state + controls, owned by AppShell so tasks finishing in
   *  a non-active workspace can still ring. */
  soundEnabled?: boolean;
  onSoundToggle?: () => void;
  playDoneSound?: () => void;
  unlockAudio?: () => void;
  /** Keeps the completion sound's audio running until the returned release is called. */
  holdAudio?: () => () => void;
}

export interface Props extends
  ChatTarget,
  ChatNewSession,
  ChatEvents,
  ChatPanels,
  ChatToolbar,
  ChatWorkspace,
  ChatInitialPrompt,
  ChatSound {}

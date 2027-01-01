import type { ReactNode, Ref } from "react";
import type { SessionInfo } from "@pi-web-desktop/session-content/types";
import type { ProjectPinRequest, WorkspaceCatalog } from "@pi-web-desktop/component-sdk/web";
import type { SidebarProject, SidebarRow } from "@web/workspace/sidebar/session-tree";
import type { ArchiveDeleteScope } from "@web/workspace/sidebar/sidebar-menus";
import type { NewSessionContext, NewSessionOptions, NewSessionTarget, ProjectChoice } from "@web/workspace/projects/new-session-context";
import type { DesktopFilesView } from "../files/explorer/DesktopFiles";
import type { SidebarMenuAnchor } from "./SidebarMenu";

export interface FileManagerAvailability {
  supported: boolean;
  reason: string | null;
  platform: string;
}

declare global {
  interface Window {
    piDesktop?: {
      selectDirectory: () => Promise<string | null>;
    };
  }
}

/** How a pick in the sidebar opens a session. */
export interface SelectSessionOptions {
  /** Leave a phone's drawer open: the sidebar has more to show (a fork's revealed row and its toast). */
  keepSidebarOpen?: boolean;
}

export interface Props {
  selectedSessionId: string | null;
  /** The mounted chat, even when it is hidden. Re-select it without prefetching. */
  mountedSessionId?: string | null;
  onSelectSession: (session: SessionInfo, isRestore?: boolean, entryId?: string, blockIndex?: number, options?: SelectSessionOptions) => void;
  /** The row menu's "Insert into chat": the session joins the open composer as a chip. */
  onInsertSessionReference?: (session: SessionInfo) => void;
  /** A side chat's search hit: its parent opens, then the side chat's tab. */
  onSelectSideChat: (session: SessionInfo) => void;
  /** projectKey: the target's project identity when it is known (a group's "+", the composer's bar). */
  onNewSession?: (sessionId: string, cwd: string, projectKey?: string | null, options?: NewSessionOptions) => void;
  /** What the bar above a fresh composer moves through (`SessionSidebarControl`). */
  controlRef?: Ref<SessionSidebarControl>;
  /** The sidebar's cwd as the bar above a fresh composer shows it; reported when that changes. */
  onNewSessionContextChange?: (context: NewSessionContext | null) => void;
  initialSessionId?: string | null;
  /** `initialSessionId` is the URL's `?session=`: a toast says so when it is gone. */
  initialSessionLinked?: boolean;
  skipInitialProjectSelection?: boolean;
  onInitialRestoreDone?: () => void;
  refreshKey?: number;
  onSessionDeleted?: (sessionId: string) => void;
  selectedCwd?: string | null;
  onCwdChange?: (
    cwd: string | null,
    projectRoot?: string | null,
    projectKey?: string | null,
  ) => void;
  onOpenFile?: (filePath: string, fileName: string, options?: { sourceSessionId?: string | null; modeHint?: "diff" }) => void;
  /** The explorer moved or renamed an entry (lexical paths, as tabs hold them). */
  onFileEntryMoved?: (from: string, to: string) => void;
  onFileEntryDeleted?: (path: string) => void;
  onOpenTerminal?: (cwd: string) => void;
  /** Undefined shows the mobile tabs. Null waits for the desktop rail to mount. */
  desktopFilesHost?: HTMLElement | null;
  desktopFilesVisible?: boolean;
  onDesktopFilesOpen?: () => void;
  onDesktopFilesClose?: () => void;
  desktopActiveFilePath?: string | null;
  explorerRefreshKey?: number;
  onExplorerRefresh?: () => void;
  onAtMention?: (relativePath: string, isDir: boolean) => void;
  onAtMentions?: (entries: Array<{ path: string; isDir: boolean }>) => void;
  /** Fired when sessions that are not currently selected finish running.
   *  Lets the app play a cross-workspace completion tone. `since`: no earlier
   *  than the poll that last saw them running (a chime claim's bound, #1688). */
  onBackgroundTaskDone?: (sessionIds: string[], since: number) => void;
  /**
   * Sessions that finished while the tab was hidden (#1484): usually the
   * selected one, which `unreadSessionIds` excludes. Counted by the favicon
   * until the tab is opened again; never persisted, never dotted.
   */
  hiddenFinishedSessionIds?: Set<string>;
  onRunningSessionIdsChange?: (ids: Set<string>) => void;
  onSessionsChange?: (sessions: SessionInfo[]) => void;
  onWorkspaceCatalog?: (catalog: WorkspaceCatalog) => void;
  renderWorkspaceEntry?: (fitHeader: () => void) => ReactNode;
  /** Collapses the left sidebar from its top-right header control. */
  onCollapseSidebar?: () => void;
  /**
   * Whether the sidebar is on screen (`sidebarOpen` in AppShell). A closed one
   * still mounts everything — its rows and the file explorer keep their state for
   * the next open — but nothing on it is read: the tree stops its clock, and CSS
   * stops rendering the panel once it has finished closing (`sidebar-settled`).
   */
  visible?: boolean;
}

/**
 * How the bar above a fresh composer (apps/web/src/workspace/projects/NewSessionContextBar.tsx)
 * moves it: the sidebar keeps the cwd and the project identity, so every
 * move goes through here, as the sidebar's own "+" buttons do.
 */
export interface SessionSidebarControl {
  /** Identity, then the sidebar's cwd, then `onNewSession`, as any new session. */
  startNewSessionIn(target: NewSessionTarget): void;
  /** The header "+" (Ctrl+Alt+N too): false when the sidebar has no folder to start in; true also when it asks for one because that folder is gone. */
  startNewSession(): boolean;
  /**
   * Opens the folder picker; the validated folder goes to `onPicked`, which
   * decides whether to start there. Focus goes back to `returnFocusTo` when
   * the picker closes without moving the composer.
   */
  openFolderForNewSession(onPicked: (target: NewSessionTarget) => void, returnFocusTo: HTMLElement | null): void;
  /** "Use default directory": today's ~/pi-cwd folder, validated as the folder picker's, goes to `onPicked`. */
  openDefaultDirectoryForNewSession(onPicked: (target: NewSessionTarget) => void): void;
  /** The no-project page's "Starter project": ~/pi-cwd/starter, created if missing, validated as above. */
  openStarterProjectForNewSession(onPicked: (target: NewSessionTarget) => void): void;
  /** Lists the worktrees of the sidebar's cwd again (the composer's worktree menu opening). */
  refreshWorktrees(): void;
  /** Creates a worktree of `project` and lists it at once; the caller starts the session in it. */
  createWorktree(project: ProjectChoice, branch: string): Promise<{ path: string } | { error: string }>;
  /** Opens a listed session as picking it from the list does (a side chat as
   *  its parent's tab, as a search hit opens it); false when it is not listed. */
  openSession(sessionId: string): boolean;
  openSessionSearch(): void;
  openDesktopFiles(view: DesktopFilesView): void;
  pinProject(request: ProjectPinRequest): Promise<boolean>;
}

export interface ProjectSelection {
  root: string;
  key: string;
}

export type SessionRow = Extract<SidebarRow, { kind: "session" }>;

/**
 * The one popup menu of the sidebar; kept here, above the virtualized rows.
 * `askDelete`: a menu turned into its delete question (a group's "Delete all
 * sessions", an archive header's "Delete all", the archive bar's two).
 */
export type SidebarMenuState =
  | { kind: "row"; row: SessionRow; anchor: SidebarMenuAnchor; opener: HTMLElement | null }
  | { kind: "group"; project: SidebarProject; olderCount: number; allCount: number; anchor: SidebarMenuAnchor; opener: HTMLElement | null; askDelete?: boolean }
  | { kind: "archive-group"; project: SidebarProject; anchor: SidebarMenuAnchor; opener: HTMLElement | null; askDelete?: boolean }
  | { kind: "archive"; anchor: SidebarMenuAnchor; opener: HTMLElement; askDelete?: ArchiveDeleteScope }
  /** The files' Upload key: files, or a folder with its subfolders. */
  | { kind: "upload"; anchor: SidebarMenuAnchor; opener: HTMLElement };

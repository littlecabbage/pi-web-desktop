import type { FileTreeHiddenReason } from "@pi-web-desktop/contracts/file-types";

/** Why a listed entry is normally left out; only listings with `hidden=1` report it. */
export type HiddenReason = Exclude<FileTreeHiddenReason, "always">;

export interface FileEntry {
  name: string;
  isDir: boolean;
  size: number;
  modified: string;
  /** Where a directory link leads when that is outside the browsable roots. */
  outsideLinkTarget?: string;
  /** That target contains the project or the home folder. */
  outsideLinkEncloses?: boolean;
  hidden?: HiddenReason;
}

export interface FileNode {
  name: string;
  fullPath: string;
  isDir: boolean;
  size: number;
  children?: FileNode[];
  loaded?: boolean;
  outsideLinkTarget?: string;
  outsideLinkEncloses?: boolean;
  hidden?: HiddenReason;
}

export interface Props {
  cwd: string;
  onOpenFile: (filePath: string, fileName: string, options?: OpenFileOptions) => void;
  refreshKey?: number;
  onAtMention?: (relativePath: string, isDir: boolean) => void;
  /** Files and folders (an uploaded folder is mentioned as `folder/`). */
  onAtMentions?: (entries: Array<{ path: string; isDir: boolean }>) => void;
  onUploadBusyChange?: (busy: boolean) => void;
  changesCollapsed: boolean;
  /** Dedicated Git tab stays on changes even when there are none. */
  gitTab?: boolean;
  activeFilePath?: string | null;
  onChangesCountChange?: (count: number) => void;
  fileSearchOpen?: boolean;
  onFileSearchOpenChange?: (open: boolean) => void;
  /** Also list what Git ignores, dimmed (the explorer bar's switch). */
  showHidden?: boolean;
  /** Phone layout (the sidebar's `isMobile`): ⋯ always shown, the menu a bottom sheet. */
  mobile?: boolean;
  /** Shows a notice in the sidebar's toast (the one session archive uses). */
  onToast?: (toast: FileExplorerToast) => void;
  /**
   * "Show in Finder" (Explorer, file manager) in a row's menu: the entry
   * selected in its folder. Absent where the server cannot raise a window for
   * this browser. `reveal` resolves the message of a failure, or null.
   */
  fileManager?: { label: string; reveal: (path: string) => Promise<string | null> };
  /** An entry moved or was renamed here, so open tabs of it can follow. */
  onEntryMoved?: (from: string, to: string) => void;
  onEntryDeleted?: (path: string) => void;
}

/** A notice for the sidebar's toast. */
export interface FileExplorerToast {
  message: string;
  actions?: { id: string; label: string; onClick: () => void }[];
  /** Stays until dismissed (failed uploads). */
  sticky?: boolean;
  /** Waits for an answer (an upload conflict's Replace or Skip): stays, and later notices wait behind it. */
  question?: boolean;
}

export interface FileExplorerHandle {
  /** Files, or one folder with its subfolders. */
  openUploadPicker: (kind: "files" | "folder") => void;
  /** Starts naming a new folder at the top of the tree. */
  createFolder: () => void;
}

export type OpenFileOptions = { sourceSessionId?: string | null; modeHint?: "diff" };

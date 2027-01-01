import type { FileLineRange, FileLinkTarget } from "@web/content/file-links/file-links";
import type { TextEditInfo } from "@pi-web-desktop/contracts/file-types";
import type { ReactNode, RefObject } from "react";
import type { FileViewerDisplayMode as DisplayMode, FileViewerState } from "@web/workspace/files/viewer/file-viewer-state";

export interface Props {
  filePath: string;
  cwd?: string;
  sourceSessionId?: string | null;
  onOpenFile?: (filePath: string, target?: FileLinkTarget) => void;
  onMentionLines?: (relativePath: string, startLine: number, endLine: number) => void;
  /** Insert this file's relative path into the chat input (a mention). */
  onAtMention?: (relativePath: string, isDir: boolean) => void;
  /** Quote text selected in the Markdown preview; absent while the setting is off or the tab is not shown. */
  renderQuote?: (root: RefObject<HTMLElement | null>, path: string) => ReactNode;
  gitRefreshKey?: number;
  initialDisplayMode?: DisplayMode;
  /** PDF page to open on first render (`#page=N` from a markdown link). */
  initialPage?: number;
  /** Source lines to show and mark on first render (`:42`, `:10-20` from a link). */
  initialLines?: FileLineRange;
  initialState?: FileViewerState;
  onStateChange?: (state: FileViewerState) => void;
  watchEnabled?: boolean;
}

export interface FileData {
  content: string;
  language: string;
  size: number;
  nextOffset: number;
  truncated: boolean;
  // A NUL in the first bytes (core/src/files/text-preview.ts): no text view, only the download.
  binary?: boolean;
  // A first chunk's answer to whether the file can be edited here (ADR 0009).
  edit?: TextEditInfo;
}

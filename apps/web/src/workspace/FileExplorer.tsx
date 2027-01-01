"use client";

import { apiFetch as fetch, apiPath } from "@pi-web-desktop/component-sdk/client";
import { createContext, forwardRef, useContext, useState, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { Button, IconButton, Input, PanelState, Progress, cn } from "@pi-web-desktop/ui/ui";
import { FileActions, FileChevron, FileTree, FileTreeRow, GitStatusBadge } from "./FileTreeRows";
import { GitChangesPanel } from "./GitChangesPanel";
import { getFileIcon, FolderIcon } from "@pi-web-desktop/ui/FileIcons";
import { CopyIcon, DownloadIcon, FolderOpenIcon, FolderPlusIcon, MentionIcon, PencilIcon, SearchIcon, SpinnerIcon, TrashIcon, UploadIcon } from "@pi-web-desktop/ui/SidebarIcons";
import { SidebarMenu, SidebarMenuQuestion, type SidebarMenuAnchor, type SidebarMenuItem, type SidebarMenuSelectEvent } from "./SidebarMenu";
import {
  encodeFilePathForApi,
  getFileDirectory,
  getFileName,
  getRelativeFilePath,
  joinFilePath,
  normalizeFilePathSlashes,
} from "@/lib/file-paths";
import type { GitFileStatus, GitStatusResponse } from "@/lib/git-types";
import type { FileIndexEntry } from "@/lib/file-fuzzy";
import {
  collectDroppedItems,
  fileUploadItems,
  MAX_UPLOAD_TOTAL_BYTES,
  pickedFolderItems,
  summarizeNames,
  uploadFiles,
  uploadTopEntries,
  uploadTotalBytes,
  type CollectedUpload,
  type DroppedItem,
  type UploadConflictStrategy,
  type UploadItem,
  type UploadResponse,
} from "@/lib/file-upload-client";
import { formatImageBytes } from "@/lib/model-image-limits";
import { buildSearchTree, firstShownFile, type SearchTreeNode } from "@/lib/search-tree";
import type { FileTreeHiddenReason } from "@/lib/file-tree-visibility";
import { createExpandedPathsMemory } from "@/lib/file-tree-expansion";
import { droppedItems } from "@/hooks/useDragDrop";
import { useI18n } from "@/hooks/useI18n";
import type { Translate } from "@/lib/i18n/types";
import { errorMessage } from "@/lib/errors";
import { copyText } from "@/lib/clipboard";
import { buildAtMentionText } from "@/lib/file-fuzzy";
import { createFolder, deleteFileEntry, FILE_ENTRY_DRAG_MIME, fileEntryDragData, moveFileEntry } from "@/lib/file-manage-client";
/** Why a listed entry is normally left out; only listings with `hidden=1` report it. */
type HiddenReason = Exclude<FileTreeHiddenReason, "always">;

interface FileEntry {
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

interface FileNode {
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

interface Props {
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

// React's types lack the folder picker's attribute.
const FOLDER_INPUT_PROPS = { webkitdirectory: "" } as React.InputHTMLAttributes<HTMLInputElement>;

export interface FileExplorerHandle {
  /** Files, or one folder with its subfolders. */
  openUploadPicker: (kind: "files" | "folder") => void;
  /** Starts naming a new folder at the top of the tree. */
  createFolder: () => void;
}

/** The explorer's create / rename / move / delete, shared with every row. */
interface FileManageApi {
  activeFilePath?: string;
  /** The row whose menu is open. */
  menuPath: string | null;
  /**
   * A row's ⋯ (beside the button) or right-click (at the pointer); the shared
   * sidebar menu. `change`: the row is a changed file's.
   */
  openMenu: (node: FileNode, anchor: SidebarMenuAnchor, opener: HTMLElement | null, change?: GitFileStatus) => void;
  /** Phone layout: ⋯ always shown and bigger, the menu a bottom sheet, no quick Mention. */
  mobile: boolean;
  renamingPath: string | null;
  creatingIn: string | null;
  startRename: (path: string) => void;
  startCreateFolder: (directory: string) => void;
  cancelEdit: () => void;
  submitRename: (node: FileNode, name: string) => void;
  submitCreateFolder: (directory: string, name: string) => void;
  draggingPath: string | null;
  startDrag: (path: string) => void;
  endDrag: () => void;
  /** Whether the dragged row may land in `directory` (not its own folder, not inside itself). */
  canDropInto: (directory: string) => boolean;
  moveInto: (directory: string) => void;
}

const FileManageContext = createContext<FileManageApi | null>(null);

export interface BuildFileMenuItemsOptions {
  node: Pick<FileNode, "name" | "fullPath" | "isDir">;
  cwd: string;
  t: Translate;
  onAtMention?: (relativePath: string, isDir: boolean) => void;
  onCopyPath: (fullPath: string) => void;
  /** This and the ones below: left out, the item is too. */
  onDownload?: (node: Pick<FileNode, "name" | "fullPath">) => void;
  fileManager?: { label: string; reveal: (path: string) => Promise<string | null> } | null;
  onRevealFailure: (failure: string) => void;
  onRename?: (fullPath: string) => void;
  onNewFolder?: (fullPath: string) => void;
  onDelete?: (event: SidebarMenuSelectEvent) => void;
}

// The session rows' menu, with a file's actions: what is done to the entry
// first, then where it is and what it is called, Delete last in red.
export function buildFileMenuItems({
  node,
  cwd,
  t,
  onAtMention,
  onCopyPath,
  onDownload,
  fileManager,
  onRevealFailure,
  onRename,
  onNewFolder,
  onDelete,
}: BuildFileMenuItemsOptions): SidebarMenuItem[] {
  const items: SidebarMenuItem[] = [];
  if (onAtMention) {
    items.push({
      type: "item",
      id: "mention",
      label: t("files.insertPath"),
      icon: <MentionIcon size={14} />,
      onSelect: () => onAtMention(getRelativeFilePath(node.fullPath, cwd), node.isDir),
    });
  }
  items.push({
    type: "item",
    id: "copy-path",
    label: t("files.copyPath"),
    icon: <CopyIcon />,
    shortcut: "C",
    onSelect: () => onCopyPath(node.fullPath),
  });
  if (!node.isDir && onDownload) {
    items.push({
      type: "item",
      id: "download",
      label: t("files.downloadItem"),
      icon: <DownloadIcon />,
      onSelect: () => onDownload(node),
    });
  }
  if (fileManager) {
    items.push({
      type: "item",
      id: "reveal",
      label: fileManager.label,
      icon: <FolderOpenIcon />,
      onSelect: () => {
        void fileManager.reveal(node.fullPath).then((failure) => {
          if (failure) onRevealFailure(failure);
        });
      },
    });
  }
  const onNewFolderHere = node.isDir ? onNewFolder : undefined;
  if (onRename || onNewFolderHere) items.push({ type: "separator", id: "separator-edit" });
  if (onRename) {
    items.push({
      type: "item",
      id: "rename",
      label: t("files.rename"),
      icon: <PencilIcon />,
      shortcut: "R",
      onSelect: () => onRename(node.fullPath),
    });
  }
  if (onNewFolderHere) {
    items.push({
      type: "item",
      id: "new-folder",
      label: t("files.newFolder"),
      icon: <FolderPlusIcon />,
      shortcut: "N",
      onSelect: () => onNewFolderHere(node.fullPath),
    });
  }
  if (onDelete) {
    items.push({ type: "separator", id: "separator-delete" });
    items.push({
      type: "item",
      id: "delete",
      label: `${t("files.delete")}…`,
      icon: <TrashIcon />,
      shortcut: "D",
      danger: true,
      onSelect: onDelete,
    });
  }
  return items;
}

// A folder hovered this long during a drag opens, so a deep target is reachable.
const DRAG_EXPAND_DELAY_MS = 600;

function isSameOrInside(target: string, ancestor: string): boolean {
  const a = normalizeFilePathSlashes(target);
  const b = normalizeFilePathSlashes(ancestor).replace(/\/$/, "");
  return a === b || a.startsWith(`${b}/`);
}

function InlineNameInput({
  initial,
  isDir,
  onSubmit,
  onCancel,
}: {
  initial: string;
  isDir: boolean;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef(false);
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    // The name without its extension, as Finder and VS Code select it.
    const dot = isDir ? -1 : initial.lastIndexOf(".");
    input.setSelectionRange(0, dot > 0 ? dot : initial.length);
  }, [initial, isDir]);
  const finish = (submit: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    const name = inputRef.current?.value.trim() ?? "";
    if (submit && name && name !== initial) onSubmit(name);
    else onCancel();
  };
  return (
    <Input
      ref={inputRef}
      aria-label={t(initial ? "files.rename" : "files.newFolder")}
      defaultValue={initial}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key !== "Enter" && event.key !== "Escape") return;
        event.preventDefault();
        finish(event.key === "Enter");
        event.currentTarget.closest<HTMLElement>('[role="treeitem"]')?.focus();
      }}
      onBlur={() => finish(true)}
      spellCheck={false}
      className="file-tree-rename"
    />
  );
}

/** The row a new folder is named in, at the top of its parent's entries. */
function NewFolderRow({ directory, depth }: { directory: string; depth: number }) {
  const manage = useContext(FileManageContext);
  if (!manage || manage.creatingIn !== directory) return null;
  return (
    <div className="workspace-nav-row gap-1 pr-2" style={{ paddingInlineStart: 8 + depth * 14 }}>
      <FileChevron />
      <span className="flex shrink-0 items-center"><FolderIcon size={14} open={false} /></span>
      <InlineNameInput
        initial=""
        isDir
        onSubmit={(name) => manage.submitCreateFolder(directory, name)}
        onCancel={manage.cancelEdit}
      />
    </div>
  );
}

type UploadPhase = "idle" | "checking" | "uploading";

// Each folder's open directories for the page's life, so moving to another
// project and back (a session picked in another group) does not fold the tree.
const expandedPathsByCwd = createExpandedPathsMemory();


async function responseError(res: Response, fallback: string): Promise<Error> {
  let message = `${fallback} (HTTP ${res.status})`;
  try {
    const data = await res.json() as { error?: string };
    if (data.error) message = data.error;
  } catch {
    // ignore non-JSON error bodies
  }
  return new Error(message);
}

async function fetchEntries(dirPath: string, showHidden = false): Promise<FileNode[]> {
  const encoded = encodeFilePathForApi(dirPath);
  const res = await fetch(`/api/files/${encoded}?type=list${showHidden ? "&hidden=1" : ""}`);
  if (!res.ok) throw await responseError(res, "Failed to load files");
  const data = await res.json() as { entries?: FileEntry[] };
  return (data.entries ?? []).map((e) => ({
    name: e.name,
    fullPath: joinFilePath(dirPath, e.name),
    isDir: e.isDir,
    size: e.size,
    children: e.isDir ? [] : undefined,
    loaded: !e.isDir,
    outsideLinkTarget: e.outsideLinkTarget,
    outsideLinkEncloses: e.outsideLinkEncloses,
    hidden: e.hidden,
  }));
}

/**
 * What a tree refresh does to a folder's listing: an open folder lists again,
 * a collapsed one forgets it and lists when next opened (a file dropped onto
 * its row). An open folder whose listing failed asks again too, as the network
 * may be back; one never listed has nothing to refresh.
 */
export function listingOnRefresh(folder: { open: boolean; loaded: boolean; loading: boolean; failed: boolean }): "list" | "forget" | null {
  if (folder.loaded) return folder.open ? "list" : "forget";
  return folder.open && folder.failed && !folder.loading ? "list" : null;
}

// Sends the target the operator was shown, so a link pointed elsewhere since
// the listing is refused instead of granting a directory nobody looked at.
async function allowOutsideLink(linkPath: string, target: string): Promise<void> {
  const res = await fetch(`/api/files/${encodeFilePathForApi(linkPath)}?type=allow-link`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target }),
  });
  if (!res.ok) throw await responseError(res, "Failed to allow the linked folder");
}

const EMPTY_GIT_FILES: GitFileStatus[] = [];

async function fetchGitStatus(cwd: string, signal: AbortSignal): Promise<GitStatusResponse> {
  const params = new URLSearchParams({ cwd });
  const res = await fetch(`/api/git/status?${params.toString()}`, { signal });
  if (!res.ok) throw new Error(`Failed to load Git status (HTTP ${res.status})`);
  return res.json() as Promise<GitStatusResponse>;
}

function OutsideLinkIcon({ size = 11 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}

function FileMarker({ label, color }: { label: string; color: string }) {
  return (
    <span role="img" title={label} aria-label={label} className="flex size-3.5 shrink-0 items-center justify-center">
      <span className={cn("size-1.5 rounded-full", color)} />
    </span>
  );
}

// Listed only while the explorer shows ignored files: dimmed like VS Code's
// ignored entries, the reason in the name's tooltip.
const HIDDEN_ENTRY_OPACITY = 0.55;
const HIDDEN_REASON_KEYS = {
  ignored: "files.hiddenIgnored",
  excluded: "files.hiddenExcluded",
} as const satisfies Record<HiddenReason, string>;

export function TreeNode({
  node,
  depth,
  cwd,
  onOpenFile,
  onAtMention,
  expandedPaths,
  onToggleExpanded,
  refreshToken,
  highlightedPaths,
  gitStatusByPath,
  changedDirectoryPaths,
  showHidden = false,
  parentHidden,
  dropTargetPath,
  onDropFiles,
  onDropTargetChange,
  t,
}: {
  node: FileNode;
  depth: number;
  cwd: string;
  onOpenFile: (filePath: string, fileName: string, options?: OpenFileOptions) => void;
  onAtMention?: (relativePath: string, isDir: boolean) => void;
  expandedPaths: Set<string>;
  onToggleExpanded: (fullPath: string, open: boolean) => void;
  refreshToken?: string;
  highlightedPaths: Set<string>;
  gitStatusByPath: Map<string, GitFileStatus>;
  changedDirectoryPaths: Set<string>;
  showHidden?: boolean;
  /** Set inside a hidden directory: Git has no answer there, so its entries inherit the reason. */
  parentHidden?: HiddenReason;
  dropTargetPath?: string | null;
  onDropFiles?: (directory: string, items: DroppedItem[]) => void;
  onDropTargetChange?: (path: string | null) => void;
  t: Translate;
}) {
  const manage = useContext(FileManageContext);
  const renaming = manage?.renamingPath === node.fullPath;
  const open = expandedPaths.has(node.fullPath);
  const hidden = node.hidden ?? parentHidden;
  const isDropTarget = node.isDir && dropTargetPath === node.fullPath;
  const highlighted = highlightedPaths.has(node.fullPath);
  const normalizedPath = normalizeFilePathSlashes(node.fullPath);
  const gitStatus = gitStatusByPath.get(normalizedPath);
  const containsGitChanges = node.isDir && (
    gitStatus !== undefined || changedDirectoryPaths.has(normalizedPath)
  );
  const [children, setChildren] = useState<FileNode[]>(node.children ?? []);
  const [loaded, setLoaded] = useState(node.loaded ?? false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [allowedLinkTarget, setAllowedLinkTarget] = useState<string | null>(null);
  const [allowingLink, setAllowingLink] = useState(false);
  const [allowLinkError, setAllowLinkError] = useState<string | null>(null);
  // A link leading outside the project is refused until the operator allows
  // its target, so it asks for that instead of listing (#748).
  const pendingLinkTarget = node.outsideLinkTarget && node.outsideLinkTarget !== allowedLinkTarget
    ? node.outsideLinkTarget
    : null;

  // A listing that reports the link again (a server restart forgets allowed
  // targets, or the link was pointed elsewhere) needs a new decision.
  useEffect(() => {
    setAllowedLinkTarget(null);
    setAllowLinkError(null);
  }, [node.outsideLinkTarget]);

  const loadChildren = useCallback(async (force = false) => {
    if (loaded && !force) return;
    setLoading(true);
    try {
      const entries = await fetchEntries(node.fullPath, showHidden);
      setChildren(entries);
      setLoaded(true);
      // Cleared only now, so a retry that fails again keeps its line in place.
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [loaded, node.fullPath, showHidden]);

  // The switch changes what every listing holds: reload an open directory now
  // and a collapsed one when it next opens.
  const listedShowHiddenRef = useRef(showHidden);
  useEffect(() => {
    if (listedShowHiddenRef.current === showHidden) return;
    listedShowHiddenRef.current = showHidden;
    if (!loaded) return;
    if (open && !pendingLinkTarget) loadChildren(true);
    else setLoaded(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showHidden]);

  // A folder opened from anywhere lists itself: mounted open (a restored set,
  // a hidden folder left expanded), opened by a drag hovering it, or by the
  // menu's New folder.
  useEffect(() => {
    if (node.isDir && open && !loaded && !loading && !pendingLinkTarget) loadChildren();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Re-fetch children when the tree refreshes (see listingOnRefresh).
  useEffect(() => {
    if (refreshToken === undefined || pendingLinkTarget) return;
    const action = listingOnRefresh({ open, loaded, loading, failed: loadError !== null });
    if (action === "list") loadChildren(true);
    else if (action === "forget") setLoaded(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshToken]);

  const handleClick = useCallback(() => {
    if (node.isDir) {
      const next = !open;
      onToggleExpanded(node.fullPath, next);
      if (next && !loaded && !pendingLinkTarget) loadChildren();
    } else {
      onOpenFile(node.fullPath, node.name);
    }
  }, [node.isDir, node.fullPath, node.name, loaded, open, pendingLinkTarget, loadChildren, onOpenFile, onToggleExpanded]);

  // A dragged row hovering a closed folder opens it after a moment.
  const dragging = manage?.draggingPath != null;
  useEffect(() => {
    if (!isDropTarget || !dragging || open || pendingLinkTarget) return;
    const timer = setTimeout(() => onToggleExpanded(node.fullPath, true), DRAG_EXPAND_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isDropTarget, dragging, open, pendingLinkTarget, node.fullPath, onToggleExpanded]);

  // Where a dragged row dropped here lands: this folder, or a file's own folder.
  const moveTargetDirectory = node.isDir ? node.fullPath : getFileDirectory(node.fullPath);

  const handleAllowLink = useCallback(async (event: React.MouseEvent) => {
    event.stopPropagation();
    if (!pendingLinkTarget) return;
    // A link to `/`, `~` or a parent of the project opens far more than a
    // sibling folder, and a cloned repository can contain one.
    if (node.outsideLinkEncloses && !window.confirm(t("files.allowEnclosingLinkConfirm", { target: pendingLinkTarget }))) {
      return;
    }
    setAllowingLink(true);
    setAllowLinkError(null);
    try {
      await allowOutsideLink(node.fullPath, pendingLinkTarget);
      setAllowedLinkTarget(pendingLinkTarget);
      await loadChildren(true);
    } catch (error) {
      setAllowLinkError(errorMessage(error));
    } finally {
      setAllowingLink(false);
    }
  }, [node.fullPath, node.outsideLinkEncloses, pendingLinkTarget, loadChildren, t]);

  const isCurrent = manage?.activeFilePath === normalizeFilePathSlashes(node.fullPath);
  const menuOpen = manage?.menuPath === node.fullPath;
  const openMenu = manage && !renaming
    ? (anchor: SidebarMenuAnchor, opener: HTMLElement | null) => manage.openMenu(node, anchor, opener)
    : undefined;

  return (
    <div role="none">
      <FileTreeRow
        depth={depth}
        expanded={node.isDir ? open : undefined}
        aria-current={isCurrent || undefined}
        onClick={handleClick}
        menuOpen={menuOpen}
        openMenu={openMenu}
        draggable={Boolean(manage) && !renaming}
        onDragStart={manage ? (event) => {
          // Dropped onto the composer, it becomes a mention (useDragDrop).
          const mention = buildAtMentionText(getRelativeFilePath(node.fullPath, cwd), node.isDir);
          event.dataTransfer.setData(FILE_ENTRY_DRAG_MIME, fileEntryDragData(node.fullPath, mention));
          event.dataTransfer.setData("text/plain", mention);
          event.dataTransfer.effectAllowed = "copyMove";
          manage.startDrag(node.fullPath);
        } : undefined}
        onDragEnd={manage ? () => manage.endDrag() : undefined}
        onDragOver={(event) => {
          if (manage?.draggingPath && event.dataTransfer.types.includes(FILE_ENTRY_DRAG_MIME)) {
            event.stopPropagation();
            if (!manage.canDropInto(moveTargetDirectory)) {
              event.dataTransfer.dropEffect = "none";
              onDropTargetChange?.(null);
              return;
            }
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            onDropTargetChange?.(moveTargetDirectory);
            return;
          }
          if (!node.isDir || !event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = "copy";
          onDropTargetChange?.(node.fullPath);
        }}
        onDrop={(event) => {
          if (manage?.draggingPath && event.dataTransfer.types.includes(FILE_ENTRY_DRAG_MIME)) {
            event.preventDefault();
            event.stopPropagation();
            onDropTargetChange?.(null);
            if (manage.canDropInto(moveTargetDirectory)) manage.moveInto(moveTargetDirectory);
            else manage.endDrag();
            return;
          }
          if (!node.isDir || !event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.stopPropagation();
          onDropTargetChange?.(null);
          onDropFiles?.(node.fullPath, droppedItems(event.dataTransfer));
        }}
        style={{
          opacity: manage?.draggingPath === node.fullPath ? 0.5 : undefined,
          background: isDropTarget ? "color-mix(in srgb, var(--accent) 16%, transparent)" : undefined,
          outline: isDropTarget ? "1px dashed var(--accent)" : undefined,
          outlineOffset: isDropTarget ? -1 : undefined,
        }}
      >
        <FileChevron open={node.isDir ? open : undefined} />
        <span className="flex shrink-0 items-center" style={{ opacity: hidden ? HIDDEN_ENTRY_OPACITY : undefined }}>
          {node.isDir ? <FolderIcon size={14} open={open} /> : getFileIcon(node.name, 14)}
        </span>
        {renaming && manage ? (
          <InlineNameInput
            initial={node.name}
            isDir={node.isDir}
            onSubmit={(name) => manage.submitRename(node, name)}
            onCancel={manage.cancelEdit}
          />
        ) : (
          <span
            data-hidden-reason={hidden}
            className="flex-1 truncate"
            style={{ opacity: hidden ? HIDDEN_ENTRY_OPACITY : undefined }}
            title={hidden ? `${node.fullPath}\n${t(HIDDEN_REASON_KEYS[hidden])}` : node.fullPath}
          >
            {node.name}
          </span>
        )}
        <span className="file-tree-meta">
          {pendingLinkTarget && (
            <span
              title={t("files.outsideLink", { target: pendingLinkTarget })}
              aria-label={t("files.outsideLink", { target: pendingLinkTarget })}
              className="flex size-3.5 shrink-0 items-center justify-center text-text-dim"
            >
              <OutsideLinkIcon />
            </span>
          )}
          {highlighted && <FileMarker label={t("files.newlyUploaded")} color="bg-info" />}
          {!node.isDir && gitStatus && <GitStatusBadge status={gitStatus} t={t} />}
          {containsGitChanges && <FileMarker label={t("files.containsChangedFiles")} color="bg-[var(--git-modified)]" />}
        </span>
        {loading && <SpinnerIcon size={10} className="shrink-0 text-text-dim" />}
        {!renaming && (onAtMention || manage) && (
          <FileActions
            openMenu={openMenu}
            menuOpen={menuOpen}
            mobile={manage?.mobile}
            onMention={onAtMention && (() => onAtMention(getRelativeFilePath(node.fullPath, cwd), node.isDir))}
            t={t}
          />
        )}
      </FileTreeRow>
      {node.isDir && open && pendingLinkTarget && (
        <div
          className="flex flex-col items-start gap-1 pe-2 pt-0.5 pb-1 text-[length:var(--workspace-meta-size)] text-muted-foreground"
          style={{ paddingInlineStart: 8 + (depth + 1) * 14 }}
        >
          <span className="break-all">{t("files.outsideLink", { target: pendingLinkTarget })}</span>
          {node.outsideLinkEncloses && (
            <span className="text-warning">{t("files.outsideLinkEncloses")}</span>
          )}
          <Button
            size="xs"
            variant="outline"
            onClick={handleAllowLink}
            disabled={allowingLink}
            title={t("files.allowOutsideLinkTitle", { target: pendingLinkTarget })}
          >
            {t("files.allowOutsideLink")}
          </Button>
          {allowLinkError && (
            <span role="alert" className="wrap-anywhere text-danger">{allowLinkError}</span>
          )}
        </div>
      )}
      {node.isDir && open && !pendingLinkTarget && (
        <div>
          <NewFolderRow directory={node.fullPath} depth={depth + 1} />
          {children.map((child) => (
            <TreeNode
              key={child.fullPath}
              node={child}
              depth={depth + 1}
              cwd={cwd}
              onOpenFile={onOpenFile}
              onAtMention={onAtMention}
              expandedPaths={expandedPaths}
              onToggleExpanded={onToggleExpanded}
              refreshToken={refreshToken}
              highlightedPaths={highlightedPaths}
              gitStatusByPath={gitStatusByPath}
              changedDirectoryPaths={changedDirectoryPaths}
              showHidden={showHidden}
              parentHidden={hidden}
              dropTargetPath={dropTargetPath}
              onDropFiles={onDropFiles}
              onDropTargetChange={onDropTargetChange}
              t={t}
            />
          ))}
          {children.length === 0 && loaded && !loadError && (
            <div style={{ paddingInlineStart: 8 + (depth + 1) * 14 }}>
              <PanelState className="p-1">{t("files.noFiles")}</PanelState>
            </div>
          )}
          {loadError && (
            <div style={{ paddingInlineStart: 8 + (depth + 1) * 14 }}>
              <PanelState tone="error" className="p-1">{loadError}</PanelState>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

type OpenFileOptions = { sourceSessionId?: string | null; modeHint?: "diff" };

export const FileExplorer = forwardRef<FileExplorerHandle, Props>(function FileExplorer({
  cwd,
  onOpenFile,
  refreshKey,
  onAtMention,
  onAtMentions,
  onUploadBusyChange,
  changesCollapsed,
  gitTab = false,
  activeFilePath,
  onChangesCountChange,
  fileSearchOpen = false,
  onFileSearchOpenChange,
  showHidden = false,
  onEntryMoved,
  onEntryDeleted,
  onToast,
  fileManager,
  mobile = false,
}, ref) {
  const { t } = useI18n();
  const [roots, setRoots] = useState<FileNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(new Set());
  const [treeRefreshKey, setTreeRefreshKey] = useState(0);
  const [highlightedPaths, setHighlightedPaths] = useState<Set<string>>(new Set());
  const [gitResult, setGitResult] = useState<{ cwd: string; status: GitStatusResponse | null } | null>(null);
  // Ignore the previous project's files during a switch. Null means a failed request.
  const gitStatus = gitResult?.cwd === cwd ? gitResult.status : undefined;
  const gitFiles = gitStatus?.isGitRepository ? gitStatus.files : EMPTY_GIT_FILES;
  const [uploadPhase, setUploadPhase] = useState<UploadPhase>("idle");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchPaths, setSearchPaths] = useState<string[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [searchExpanded, setSearchExpanded] = useState<Set<string>>(new Set());
  // The query `searchPaths` answers, and one whose Enter waits for its results.
  const searchPathsQueryRef = useRef<string | null>(null);
  const [searchEnterQuery, setSearchEnterQuery] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [fileDragActive, setFileDragActive] = useState(false);
  const [dropTargetPath, setDropTargetPath] = useState<string | null>(null);
  const fileDragDepthRef = useRef(0);
  // The row whose menu is open; `askDelete` swaps its items for the question.
  const [menu, setMenu] = useState<{ node: FileNode; anchor: SidebarMenuAnchor; opener: HTMLElement | null; change?: GitFileStatus; askDelete?: boolean } | null>(null);
  const menuPath = menu?.node.fullPath ?? null;
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [creatingIn, setCreatingIn] = useState<string | null>(null);
  const [draggingPath, setDraggingPath] = useState<string | null>(null);
  const toastRef = useRef(onToast);
  toastRef.current = onToast;
  const notify = useCallback((toast: FileExplorerToast) => toastRef.current?.(toast), []);
  const prevCwdRef = useRef<string | null>(null);
  const expandedPathsRef = useRef(expandedPaths);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const uploadFolderInputRef = useRef<HTMLInputElement>(null);
  const refreshToken = `${refreshKey ?? 0}:${treeRefreshKey}`;
  const uploadBusy = uploadPhase !== "idle";
  const hasSearchQuery = searchQuery.trim().length > 0;
  const uploadLabel = uploadPhase === "checking" ? t("files.checking") : t("files.uploading", { progress: uploadProgress });

  // Reuse the cached, bounded file index used by @ mentions.
  useEffect(() => {
    if (!fileSearchOpen) return;
    const query = searchQuery.trim();
    if (!query) {
      setSearchPaths([]);
      setSearchLoading(false);
      setSearchError(false);
      return;
    }
    const controller = new AbortController();
    setSearchLoading(true);
    setSearchError(false);
    const timer = setTimeout(() => {
      fetch(`/api/file-index?cwd=${encodeURIComponent(cwd)}&q=${encodeURIComponent(query)}`, { signal: controller.signal })
        .then((response) => response.ok ? response.json() as Promise<{ matches?: FileIndexEntry[] }> : Promise.reject(new Error("Search failed")))
        .then((data) => {
          searchPathsQueryRef.current = query;
          setSearchPaths((data.matches ?? []).filter((entry) => !entry.isDir).map((entry) => entry.path));
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            searchPathsQueryRef.current = query;
            setSearchPaths([]);
            setSearchError(true);
          }
        })
        .finally(() => { if (!controller.signal.aborted) setSearchLoading(false); });
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [cwd, fileSearchOpen, searchQuery]);

  // Focus the search input whenever the search panel opens.
  useEffect(() => {
    if (fileSearchOpen) searchInputRef.current?.focus();
  }, [fileSearchOpen]);

  // Results render as a tree; keep every directory that contains a match
  // expanded, while preserving the user's manual collapses as they type.
  useEffect(() => {
    if (searchPaths.length === 0) return;
    const dirs = new Set<string>();
    for (const relative of searchPaths) {
      const parts = relative.split("/");
      let path = "";
      for (let i = 0; i < parts.length - 1; i++) {
        path = path ? `${path}/${parts[i]}` : parts[i];
        dirs.add(joinFilePath(cwd, path));
      }
    }
    setSearchExpanded((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const dir of dirs) {
        if (!next.has(dir)) { next.add(dir); changed = true; }
      }
      return changed ? next : prev;
    });
  }, [cwd, searchPaths]);

  const searchRoots = useMemo(() => {
    const toFileNode = (node: SearchTreeNode): FileNode => ({
      name: node.name,
      fullPath: joinFilePath(cwd, node.path),
      isDir: node.isDir,
      size: 0,
      children: node.children.map(toFileNode),
      loaded: true,
    });
    return buildSearchTree(searchPaths).map(toFileNode);
  }, [cwd, searchPaths]);

  // An Enter typed before its results landed opens the first one now, unless
  // the text changed or the search closed meanwhile. Landing results open
  // every folder holding a match, so the tree's first file is the one on top.
  useEffect(() => {
    if (searchEnterQuery === null) return;
    if (!fileSearchOpen || searchEnterQuery !== searchQuery.trim()) {
      setSearchEnterQuery(null);
      return;
    }
    if (searchLoading || searchPathsQueryRef.current !== searchEnterQuery) return;
    setSearchEnterQuery(null);
    const file = firstShownFile(searchRoots, () => true);
    if (file) onOpenFile(file.fullPath, file.name);
  }, [fileSearchOpen, onOpenFile, searchEnterQuery, searchLoading, searchQuery, searchRoots]);

  const gitStatusByPath = useMemo(() => new Map(
    gitFiles.map((status) => [normalizeFilePathSlashes(status.filePath), status]),
  ), [gitFiles]);

  const changedDirectoryPaths = useMemo(() => {
    const directories = new Set<string>();
    const normalizedCwd = normalizeFilePathSlashes(cwd).replace(/\/$/, "");
    for (const status of gitFiles) {
      let directory = getFileDirectory(normalizeFilePathSlashes(status.filePath));
      while (directory === normalizedCwd || directory.startsWith(`${normalizedCwd}/`)) {
        directories.add(directory);
        if (directory === normalizedCwd) break;
        const parent = getFileDirectory(directory);
        if (parent === directory) break;
        directory = parent;
      }
    }
    return directories;
  }, [cwd, gitFiles]);

  const handleToggleExpanded = useCallback((fullPath: string, open: boolean) => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (open) next.add(fullPath); else next.delete(fullPath);
      return next;
    });
  }, []);

  // The result: counts, each failed file with its reason, and notes from
  // reading a dropped folder. A failure stays until dismissed; a plain success
  // goes like Undo does (its files stay highlighted, each with Mention in its
  // menu). An uploaded folder is highlighted and mentioned, not each file in it.
  const applyUploadResult = useCallback((data: UploadResponse, directory: string, notes: string[]) => {
    const uploaded = data.uploaded ?? [];
    const skipped = data.skipped ?? [];
    const errors = data.errors ?? [];
    const parts: string[] = [];
    if (uploaded.length > 0) parts.push(t("files.uploadedCount", { count: uploaded.length }));
    if (skipped.length > 0) parts.push(t("files.skippedCount", { count: skipped.length }));
    if (errors.length > 0) {
      const failures = summarizeNames(
        errors.map((item) => (item.error ? `${item.name} (${item.error})` : item.name)),
        (count) => t("files.moreNames", { count }),
      );
      parts.push(`${t("files.failedCount", { count: errors.length })}: ${failures}`);
    }
    parts.push(...notes);
    const added = uploadTopEntries(uploaded);
    const mentionAction = added.length > 0 && onAtMentions ? [{
      id: "mention",
      label: t("files.mention"),
      onClick: () => onAtMentions(added.map((entry) => ({ ...entry, path: getRelativeFilePath(joinFilePath(directory, entry.path), cwd) }))),
    }] : [];
    if (parts.length > 0) notify({ message: parts.join(" · "), actions: mentionAction, sticky: errors.length > 0 || notes.length > 0 });

    if (uploaded.length > 0) {
      setHighlightedPaths(new Set(added.map((entry) => joinFilePath(directory, entry.path))));
      setTreeRefreshKey((key) => key + 1);
    }
  }, [cwd, notify, onAtMentions, t]);

  // Replace or skip: dismissing the toast cancels the upload.
  const askConflictRef = useRef<(conflict: { directory: string; items: UploadItem[]; conflicts: string[]; nonReplaceable: string[]; notes: string[] }) => void>(() => {});

  const performUpload = useCallback(async (
    items: UploadItem[],
    strategy: UploadConflictStrategy,
    directory: string,
    notes: string[],
  ) => {
    setUploadProgress(0);
    setUploadPhase("uploading");

    try {
      const { status, data } = await uploadFiles(directory, items, strategy, setUploadProgress);
      if (status === 409 && data.conflicts?.length) {
        askConflictRef.current({ directory, items, conflicts: data.conflicts, nonReplaceable: data.nonReplaceable ?? [], notes });
        return;
      }
      if (status < 200 || status >= 300) {
        throw new Error(data.error ?? `Upload failed (HTTP ${status})`);
      }
      setUploadProgress(100);
      applyUploadResult(data, directory, notes);
    } catch (uploadFailure) {
      notify({ message: errorMessage(uploadFailure) });
    } finally {
      setUploadPhase("idle");
    }
  }, [applyUploadResult, notify]);

  askConflictRef.current = ({ directory, items, conflicts, nonReplaceable, notes }) => {
    const names = (list: string[]) => summarizeNames(list, (count) => t("files.moreNames", { count }));
    const message = [
      conflicts.length === 1
        ? t("files.conflictSummaryOne", { files: names(conflicts) })
        : t("files.conflictSummary", { count: conflicts.length, files: names(conflicts) }),
      ...(nonReplaceable.length > 0 ? [t("files.cannotReplace", { files: names(nonReplaceable) })] : []),
    ].join(" · ");
    notify({
      message,
      question: true,
      actions: [
        { id: "replace", label: t("files.replace"), onClick: () => void performUpload(items, "overwrite", directory, notes) },
        { id: "skip", label: t("files.skipExisting"), onClick: () => void performUpload(items, "skip", directory, notes) },
      ],
    });
  };

  // A dropped folder is read here, while the tree shows "checking".
  const prepareUpload = useCallback(async (collect: () => Promise<CollectedUpload>, directory: string) => {
    if (uploadBusy) return;
    setHighlightedPaths(new Set());
    setUploadProgress(0);
    setUploadPhase("checking");

    try {
      const { items, empty, failed } = await collect();
      const notes = [
        ...(empty.length > 0 ? [t("files.folderEmpty", { names: empty.join(", ") })] : []),
        ...failed.map((item) => `${item.name}: ${item.error}`),
      ];
      if (items.length === 0) {
        if (notes.length > 0) notify({ message: notes.join(" · ") });
        return;
      }
      const total = uploadTotalBytes(items);
      if (total > MAX_UPLOAD_TOTAL_BYTES) {
        notify({
          message: t("files.uploadTooLarge", { size: formatImageBytes(total), limit: formatImageBytes(MAX_UPLOAD_TOTAL_BYTES) }),
          sticky: true,
        });
        return;
      }

      const res = await fetch(
        `/api/files/${encodeFilePathForApi(directory)}?type=upload-check`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paths: items.map((item) => item.path) }),
        },
      );
      const data = await res.json().catch(() => ({})) as UploadResponse;
      if (!res.ok) throw new Error(data.error ?? `Upload check failed (HTTP ${res.status})`);

      if (data.conflicts?.length) {
        askConflictRef.current({ directory, items, conflicts: data.conflicts, nonReplaceable: data.nonReplaceable ?? [], notes });
        return;
      }

      await performUpload(items, "error", directory, notes);
    } catch (uploadFailure) {
      notify({ message: errorMessage(uploadFailure) });
    } finally {
      setUploadPhase("idle");
    }
  }, [notify, performUpload, t, uploadBusy]);

  const handleUploadInput = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    const folder = event.target === uploadFolderInputRef.current;
    event.target.value = "";
    if (files.length === 0) return;
    const items = folder ? pickedFolderItems(files) : fileUploadItems(files);
    // Every file of a chosen folder may be a dot entry: it is named as an empty folder.
    const empty = folder && items.length === 0 ? [files[0].webkitRelativePath.split("/")[0]] : [];
    void prepareUpload(async () => ({ items, empty, failed: [] }), cwd);
  }, [cwd, prepareUpload]);

  useImperativeHandle(ref, () => ({
    openUploadPicker(kind) {
      if (uploadBusy) return;
      (kind === "folder" ? uploadFolderInputRef : uploadInputRef).current?.click();
    },
    createFolder() {
      // The tree shows only without a search query; its row is at the top.
      setSearchQuery("");
      setRenamingPath(null);
      setCreatingIn(cwd);
    },
  }), [cwd, uploadBusy]);

  // A moved or renamed folder stays open under its new path.
  const remapExpanded = useCallback((from: string, to: string) => {
    setExpandedPaths((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const p of prev) {
        if (isSameOrInside(p, from)) {
          next.add(to + p.slice(from.length));
          changed = true;
        } else {
          next.add(p);
        }
      }
      return changed ? next : prev;
    });
  }, []);

  // Paths stay the explorer's own (lexical) ones: the server answers with real
  // paths, which differ under a linked cwd (`/tmp` → `/private/tmp`).
  const performMove = useCallback(async (from: string, directory: string, name: string, renamed: boolean, undo = false) => {
    const to = joinFilePath(directory, name);
    try {
      await moveFileEntry(from, directory, name);
      remapExpanded(from, to);
      onEntryMoved?.(from, to);
      setTreeRefreshKey((key) => key + 1);
      if (undo) return;
      notify({
        message: renamed
          ? t("files.renamedTo", { name })
          : t("files.movedTo", { name, directory: getRelativeFilePath(directory, cwd) || getFileName(cwd) || cwd }),
        actions: [{
          id: "undo",
          label: t("files.undo"),
          onClick: () => void performMoveRef.current(to, getFileDirectory(from), getFileName(from), renamed, true),
        }],
      });
    } catch (failure) {
      notify({ message: errorMessage(failure) });
    }
  }, [cwd, notify, onEntryMoved, remapExpanded, t]);
  const performMoveRef = useRef(performMove);
  performMoveRef.current = performMove;

  const manageApi = useMemo<FileManageApi>(() => ({
    activeFilePath: activeFilePath ? normalizeFilePathSlashes(activeFilePath) : undefined,
    menuPath,
    openMenu: (node, anchor, opener, change) => setMenu({ node, anchor, opener, change }),
    mobile,
    renamingPath,
    creatingIn,
    startRename: (path) => { setCreatingIn(null); setRenamingPath(path); },
    startCreateFolder: (directory) => { setRenamingPath(null); setCreatingIn(directory); },
    cancelEdit: () => { setRenamingPath(null); setCreatingIn(null); },
    submitRename: (node, name) => {
      setRenamingPath(null);
      void performMove(node.fullPath, getFileDirectory(node.fullPath), name, true);
    },
    submitCreateFolder: (directory, name) => {
      setCreatingIn(null);
      createFolder(directory, name)
        .then(() => {
          if (directory !== cwd) handleToggleExpanded(directory, true);
          setTreeRefreshKey((key) => key + 1);
        })
        .catch((failure) => notify({ message: errorMessage(failure) }));
    },
    draggingPath,
    startDrag: (path) => { setMenu(null); setDraggingPath(path); },
    endDrag: () => {
      setDraggingPath(null);
      fileDragDepthRef.current = 0;
      setFileDragActive(false);
      setDropTargetPath(null);
    },
    canDropInto: (directory) => draggingPath !== null
      && !isSameOrInside(directory, draggingPath)
      && normalizeFilePathSlashes(directory) !== normalizeFilePathSlashes(getFileDirectory(draggingPath)),
    moveInto: (directory) => {
      const from = draggingPath;
      setDraggingPath(null);
      fileDragDepthRef.current = 0;
      setFileDragActive(false);
      setDropTargetPath(null);
      if (from) void performMove(from, directory, getFileName(from), false);
    },
  }), [activeFilePath, creatingIn, cwd, draggingPath, handleToggleExpanded, menuPath, mobile, notify, performMove, renamingPath]);

  const deleteNode = useCallback((node: FileNode) => {
    deleteFileEntry(node.fullPath, node.isDir)
      .then(() => {
        onEntryDeleted?.(node.fullPath);
        setTreeRefreshKey((key) => key + 1);
        notify({ message: t("files.deletedEntry", { name: node.name }) });
      })
      .catch((failure) => notify({ message: errorMessage(failure) }));
  }, [notify, onEntryDeleted, t]);

  const menuItems = useMemo<SidebarMenuItem[] | undefined>(() => {
    if (!menu) return undefined;
    const { node, change } = menu;
    // A changed file's row has no name field to rename in, and once deleted
    // there is only its path to give.
    const gone = change?.status === "deleted";
    return buildFileMenuItems({
      node,
      cwd,
      t,
      onAtMention,
      onCopyPath: (fullPath) => {
        void copyText(fullPath).then(
          () => notify({ message: t("files.copiedPath") }),
          (failure) => notify({ message: errorMessage(failure) }),
        );
      },
      onDownload: change ? undefined : (target) => {
        const link = document.createElement("a");
        link.href = apiPath(`/api/files/${encodeFilePathForApi(target.fullPath)}?type=download`);
        link.download = target.name;
        link.click();
      },
      fileManager: gone ? null : fileManager,
      onRevealFailure: (failure) => notify({ message: failure }),
      onRename: change ? undefined : (fullPath) => {
        setCreatingIn(null);
        setRenamingPath(fullPath);
      },
      onNewFolder: (fullPath) => {
        handleToggleExpanded(fullPath, true);
        setRenamingPath(null);
        setCreatingIn(fullPath);
      },
      // As a session's Delete: Shift skips the question.
      onDelete: gone ? undefined : ({ shiftKey, keepOpen }) => {
        if (shiftKey) {
          deleteNode(node);
          return;
        }
        keepOpen();
        setMenu((current) => (current ? { ...current, askDelete: true } : current));
      },
    });
  }, [cwd, deleteNode, fileManager, handleToggleExpanded, menu, notify, onAtMention, t]);


  const resetFileDrag = useCallback(() => {
    fileDragDepthRef.current = 0;
    setFileDragActive(false);
    setDropTargetPath(null);
  }, []);

  const handleExplorerDragEnter = useCallback((event: React.DragEvent) => {
    if (gitTab) return;
    if (draggingPath !== null && event.dataTransfer.types.includes(FILE_ENTRY_DRAG_MIME)) {
      event.preventDefault();
      fileDragDepthRef.current += 1;
      setFileDragActive(true);
      return;
    }
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    fileDragDepthRef.current += 1;
    setFileDragActive(true);
  }, [draggingPath, gitTab]);

  const handleExplorerDragOver = useCallback((event: React.DragEvent) => {
    if (gitTab) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "none";
      return;
    }
    if (draggingPath !== null && event.dataTransfer.types.includes(FILE_ENTRY_DRAG_MIME)) {
      // Below the rows: the project folder.
      setDropTargetPath((prev) => (prev === null ? prev : null));
      if (!manageApi.canDropInto(cwd)) {
        event.dataTransfer.dropEffect = "none";
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      return;
    }
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    // Directory rows stop dragover propagation, so this handler only runs
    // while hovering the panel background: those uploads target the cwd.
    setDropTargetPath((prev) => (prev === null ? prev : null));
  }, [cwd, draggingPath, gitTab, manageApi]);

  const handleExplorerDragLeave = useCallback(() => {
    if (fileDragDepthRef.current <= 0) return;
    fileDragDepthRef.current -= 1;
    if (fileDragDepthRef.current === 0) {
      fileDragDepthRef.current = 0;
      setFileDragActive(false);
      setDropTargetPath(null);
    }
  }, []);

  // A dropped folder uploads with its subfolders; its entries were taken
  // during the drop event and are read now.
  const handleDropFiles = useCallback((directory: string, items: DroppedItem[]) => {
    resetFileDrag();
    if (items.length === 0) return;
    void prepareUpload(() => collectDroppedItems(items), directory);
  }, [prepareUpload, resetFileDrag]);

  const handleExplorerDrop = useCallback((event: React.DragEvent) => {
    if (gitTab) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (draggingPath !== null && event.dataTransfer.types.includes(FILE_ENTRY_DRAG_MIME)) {
      event.preventDefault();
      const target = dropTargetPath ?? cwd;
      if (manageApi.canDropInto(target)) manageApi.moveInto(target);
      else manageApi.endDrag();
      return;
    }
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    handleDropFiles(dropTargetPath ?? cwd, droppedItems(event.dataTransfer));
  }, [cwd, draggingPath, dropTargetPath, gitTab, handleDropFiles, manageApi]);

  const handleDropTargetChange = useCallback((path: string | null) => {
    setDropTargetPath((prev) => (prev === path ? prev : path));
  }, []);

  useEffect(() => {
    onUploadBusyChange?.(uploadBusy);
  }, [onUploadBusyChange, uploadBusy]);

  useEffect(() => () => onUploadBusyChange?.(false), [onUploadBusyChange]);

  // Declared before the cwd effect, so that one saves the set the user last saw.
  useEffect(() => {
    expandedPathsRef.current = expandedPaths;
  }, [expandedPaths]);

  // An explorer that unmounts (its cwd gone, then back) saves its folder's set too, so it comes back open.
  useEffect(() => () => {
    if (prevCwdRef.current !== null) expandedPathsByCwd.save(prevCwdRef.current, expandedPathsRef.current);
  }, []);

  useEffect(() => {
    const previousCwd = prevCwdRef.current;
    const cwdChanged = previousCwd !== cwd;
    prevCwdRef.current = cwd;

    // Swap the open directories only when cwd changes, not on refreshKey bumps.
    // The roots unmount while the new cwd loads, so each restored directory
    // mounts open and lists itself; one that is gone is never listed to look.
    if (cwdChanged) {
      if (previousCwd !== null) expandedPathsByCwd.save(previousCwd, expandedPathsRef.current);
      const restored = expandedPathsByCwd.restore(cwd);
      expandedPathsRef.current = restored;
      setExpandedPaths(restored);
      setHighlightedPaths(new Set());
      setRenamingPath(null);
      setCreatingIn(null);
      setMenu(null);
    }

    setLoading(cwdChanged);
    setError(null);
    let cancelled = false;
    fetchEntries(cwd, showHidden)
      .then((entries) => { if (!cancelled) setRoots(entries); })
      .catch((e) => { if (!cancelled) setError(errorMessage(e)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [cwd, refreshKey, treeRefreshKey, showHidden]);

  // Files changed outside pi-web (an editor, a terminal) show up once the
  // window is back in front (#1144), and a listing that failed offline once
  // the network is back.
  useEffect(() => {
    const refresh = () => setTreeRefreshKey((key) => key + 1);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    // Aborting a replaced request also stops its scan on the server (#1584).
    const controller = new AbortController();
    fetchGitStatus(cwd, controller.signal)
      .then((status) => {
        if (!cancelled) setGitResult({ cwd, status });
      })
      .catch(() => {
        if (!cancelled) setGitResult({ cwd, status: null });
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [cwd, refreshKey, treeRefreshKey]);

  useEffect(() => {
    onChangesCountChange?.(gitFiles.length);
  }, [gitFiles, onChangesCountChange]);

  return (
    <FileManageContext.Provider value={manageApi}>
    <div
      // A full-height column keeps the drag hint at the bottom of a short tree.
      className={cn("file-tree flex flex-col", mobile && "is-mobile", !gitTab && "min-h-full")}
      onDragEnter={handleExplorerDragEnter}
      onDragOver={handleExplorerDragOver}
      onDragLeave={handleExplorerDragLeave}
      onDrop={handleExplorerDrop}
    >
      <input ref={uploadInputRef} type="file" multiple hidden onChange={handleUploadInput} />
      <input ref={uploadFolderInputRef} type="file" hidden onChange={handleUploadInput} {...FOLDER_INPUT_PROPS} />
      {uploadBusy && (
        <div className="border-b border-border px-2 py-1.5">
          <div role="status" className="mb-1 truncate text-xs text-muted-foreground">
            {uploadLabel}
          </div>
          <Progress
            value={uploadPhase === "checking" ? null : uploadProgress}
            aria-label={uploadLabel}
          />
        </div>
      )}

      {fileSearchOpen && (
        <div className="px-2 pt-0.5 pb-1.5">
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-muted-foreground">
              <SearchIcon size={14} />
            </span>
            <Input
              ref={searchInputRef}
              className="h-7 pr-7 pl-7 text-xs"
              id="file-search-input"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key === "Enter") {
                  // Opens the first file as the tree shows it, as a click on it
                  // would; an Enter that ends an IME composition stays the IME's.
                  event.preventDefault();
                  const query = searchQuery.trim();
                  if (!query) return;
                  if (searchLoading || searchPathsQueryRef.current !== query) {
                    setSearchEnterQuery(query);
                    return;
                  }
                  const file = firstShownFile(searchRoots, (folder) => searchExpanded.has(folder.fullPath));
                  if (file) onOpenFile(file.fullPath, file.name);
                  return;
                }
                if (event.key !== "Escape") return;
                // Handled here: the debug panel and other document listeners leave this Escape alone.
                event.preventDefault();
                onFileSearchOpenChange?.(false);
              }}
              placeholder={t("sidebar.searchFilesPlaceholder")}
              aria-label={t("sidebar.searchFiles")}
            />
            {searchQuery && (
              <IconButton
                className="absolute top-1/2 right-0 -translate-y-1/2"
                onClick={() => { setSearchQuery(""); searchInputRef.current?.focus(); }}
                title={t("sidebar.clearSearch")}
                aria-label={t("sidebar.clearSearch")}
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 6 6 18" /><path d="m6 6 12 12" />
                </svg>
              </IconButton>
            )}
          </div>
          {hasSearchQuery && (
            <div className="pt-1">
              {searchLoading && <PanelState tone="loading">{t("sidebar.searchingFiles")}</PanelState>}
              {!searchLoading && searchError && <PanelState tone="error">{t("i18n.networkError")}</PanelState>}
              {!searchLoading && !searchError && searchPaths.length === 0 && <PanelState>{t("sidebar.noMatchingFiles")}</PanelState>}
              {!searchLoading && !searchError && searchPaths.length > 0 && (
                <FileTree label={t("sidebar.searchFiles")}>
                  {searchRoots.map((node) => (
                    <TreeNode
                      key={`${searchQuery}:${node.fullPath}`}
                      node={node}
                      depth={0}
                      cwd={cwd}
                      onOpenFile={onOpenFile}
                      onAtMention={onAtMention}
                      expandedPaths={searchExpanded}
                      onToggleExpanded={(fullPath, open) => {
                        setSearchExpanded((prev) => {
                          const next = new Set(prev);
                          if (open) next.add(fullPath); else next.delete(fullPath);
                          return next;
                        });
                      }}
                      highlightedPaths={highlightedPaths}
                      gitStatusByPath={gitStatusByPath}
                      changedDirectoryPaths={changedDirectoryPaths}
                      dropTargetPath={dropTargetPath}
                      onDropFiles={handleDropFiles}
                      onDropTargetChange={handleDropTargetChange}
                      t={t}
                    />
                  ))}
                </FileTree>
              )}
            </div>
          )}
        </div>
      )}

      <GitChangesPanel
        key={cwd}
        cwd={cwd}
        status={gitStatus}
        dedicated={gitTab}
        collapsed={changesCollapsed}
        activeFilePath={manageApi.activeFilePath}
        menuPath={menuPath}
        mobile={mobile}
        onOpenFile={onOpenFile}
        onAtMention={onAtMention}
        onMenu={manageApi.openMenu}
        t={t}
      />

      {!gitTab && (changesCollapsed || gitFiles.length === 0) && (!fileSearchOpen || !hasSearchQuery) && (
        <div className="px-[var(--workspace-row-inset)] py-[2px]">
          {loading ? (
            <PanelState tone="loading">{t("files.loading")}</PanelState>
          ) : error ? (
            <PanelState tone="error">{error}</PanelState>
          ) : (
            <NewFolderRow directory={cwd} depth={0} />
          )}
          {!loading && !error && roots.length > 0 && (
            <FileTree label={t("sidebar.tabFiles")}>
              {roots.map((node) => (
                <TreeNode
                  key={node.fullPath}
                  node={node}
                  depth={0}
                  cwd={cwd}
                  onOpenFile={onOpenFile}
                  onAtMention={onAtMention}
                  expandedPaths={expandedPaths}
                  onToggleExpanded={handleToggleExpanded}
                  refreshToken={refreshToken}
                  highlightedPaths={highlightedPaths}
                  gitStatusByPath={gitStatusByPath}
                  changedDirectoryPaths={changedDirectoryPaths}
                  showHidden={showHidden}
                  dropTargetPath={dropTargetPath}
                  onDropFiles={handleDropFiles}
                  onDropTargetChange={handleDropTargetChange}
                  t={t}
                />
              ))}
            </FileTree>
          )}
          {!loading && !error && roots.length === 0 && <PanelState>{t("files.noFiles")}</PanelState>}
        </div>
      )}

      {/* Last, pinned to the panel's bottom: at the top it pushed every row
          down as a drag came in, so the row under the pointer changed. The
          auto margin keeps it there below a short tree (sticky alone left it
          right under the last row, moving down as hovered folders opened);
          sticky keeps it in view below a long one. Drags pass through it to
          the row it covers. */}
      {fileDragActive && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none sticky bottom-0 z-1 mt-auto flex items-center gap-1.5 border-t border-border bg-sidebar px-2 py-1.5 text-[length:var(--workspace-meta-size)] text-primary select-none"
        >
          <UploadIcon size={13} className="shrink-0" />
          {t(draggingPath ? "files.dropToMove" : "files.dropToUpload", {
            directory: dropTargetPath
              ? (getRelativeFilePath(dropTargetPath, cwd) || dropTargetPath)
              : (getFileName(cwd) || cwd),
          })}
        </div>
      )}
      <SidebarMenu
        open={menu !== null}
        anchor={menu?.anchor ?? null}
        sheet={mobile}
        ariaLabel={t("sidebar.fileActions")}
        title={menu?.node.name}
        items={menu?.askDelete ? undefined : menuItems}
        cancelLabel={t("sidebar.cancel")}
        focusCancel={Boolean(menu?.askDelete)}
        focusKey={menu?.askDelete ? "ask-delete" : "items"}
        onClose={() => setMenu(null)}
        returnFocusTo={menu?.opener ?? null}
      >
        {menu?.askDelete && (
          <SidebarMenuQuestion
            heading={t("files.deleteHeading", { name: menu.node.name })}
            headingTitle={menu.node.fullPath}
            notes={[t(menu.node.isDir ? "files.deleteFolderNote" : "files.deleteNote")]}
            confirmLabel={t("files.delete")}
            cancelLabel={t("sidebar.cancel")}
            sheet={mobile}
            onConfirm={() => {
              const { node } = menu;
              setMenu(null);
              deleteNode(node);
            }}
            onCancel={() => setMenu((current) => (current ? { ...current, askDelete: false } : current))}
          />
        )}
      </SidebarMenu>
    </div>
    </FileManageContext.Provider>
  );
});

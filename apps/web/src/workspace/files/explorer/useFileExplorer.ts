import { type ForwardedRef, useState, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { apiFetch as fetch, apiPath } from "@pi-web-desktop/component-sdk/client";
import type { SidebarMenuAnchor, SidebarMenuItem } from "../../sidebar/SidebarMenu";
import {
  encodeFilePathForApi,
  getFileDirectory,
  getFileName,
  getRelativeFilePath,
  joinFilePath,
  normalizeFilePathSlashes,
} from "@pi-web-desktop/contracts/file-paths";
import type { GitFileStatus, GitStatusResponse } from "@pi-web-desktop/contracts/git-changes";
import type { FileIndexEntry } from "@pi-web-desktop/component-sdk/file-fuzzy";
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
} from "@web/client/file-upload-client";
import { formatImageBytes } from "@pi-web-desktop/contracts/model-image-limits";
import { buildSearchTree, firstShownFile, type SearchTreeNode } from "@web/workspace/files/explorer/search-tree";
import { createExpandedPathsMemory } from "@web/workspace/files/explorer/file-tree-expansion";
import { droppedItems } from "@web/platform/input/dropped-items";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { errorMessage } from "@pi-web-desktop/contracts/errors";
import { copyText } from "@web/platform/clipboard";
import { createFolder, deleteFileEntry, FILE_ENTRY_DRAG_MIME, moveFileEntry } from "@web/client/file-manage-client";
import type { FileNode, Props, FileExplorerToast, FileExplorerHandle } from "./explorer-types";
import type { FileManageApi } from "./file-management";
import { buildFileMenuItems } from "./file-menu";
import { isSameOrInside } from "./TreeNode";
import { fetchEntries } from "./directory";

type UploadPhase = "idle" | "checking" | "uploading";

// Each folder's open directories for the page's life, so moving to another
// project and back (a session picked in another group) does not fold the tree.
const expandedPathsByCwd = createExpandedPathsMemory();

const EMPTY_GIT_FILES: GitFileStatus[] = [];

async function fetchGitStatus(cwd: string, signal: AbortSignal): Promise<GitStatusResponse> {
  const params = new URLSearchParams({ cwd });
  const res = await fetch(`/api/git/status?${params.toString()}`, { signal });
  if (!res.ok) throw new Error(`Failed to load Git status (HTTP ${res.status})`);
  return res.json() as Promise<GitStatusResponse>;
}

export function useFileExplorer({
  cwd,
  onOpenFile,
  refreshKey,
  onAtMention,
  onAtMentions,
  onUploadBusyChange,
  gitTab = false,
  activeFilePath,
  onChangesCountChange,
  fileSearchOpen = false,
  showHidden = false,
  onEntryMoved,
  onEntryDeleted,
  onToast,
  fileManager,
  mobile = false,
}: Props, ref: ForwardedRef<FileExplorerHandle>) {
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

  return {
    t, roots, loading, error, expandedPaths, highlightedPaths, gitStatus, gitFiles, uploadPhase,
    uploadProgress, searchQuery, setSearchQuery, searchPaths, searchLoading, searchError, searchExpanded,
    setSearchExpanded, searchPathsQueryRef, setSearchEnterQuery, searchInputRef, fileDragActive,
    dropTargetPath, menu, setMenu, menuPath, draggingPath, uploadInputRef, uploadFolderInputRef, refreshToken,
    uploadBusy, hasSearchQuery, uploadLabel, searchRoots, gitStatusByPath, changedDirectoryPaths,
    handleToggleExpanded, handleUploadInput, manageApi, deleteNode, menuItems, handleExplorerDragEnter,
    handleExplorerDragOver, handleExplorerDragLeave, handleDropFiles, handleExplorerDrop,
    handleDropTargetChange,
  };
}

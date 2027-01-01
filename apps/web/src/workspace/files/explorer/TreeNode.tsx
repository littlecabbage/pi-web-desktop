import { useContext, useState, useCallback, useEffect, useRef } from "react";
import { Button, PanelState, cn } from "@pi-web-desktop/ui/ui";
import { FileActions, FileChevron, FileTreeRow, GitStatusBadge } from "./FileTreeRows";
import { getFileIcon, FolderIcon } from "@pi-web-desktop/ui/FileIcons";
import { SpinnerIcon } from "@pi-web-desktop/ui/SidebarIcons";
import type { SidebarMenuAnchor } from "../../sidebar/SidebarMenu";
import { getFileDirectory, getRelativeFilePath, normalizeFilePathSlashes } from "@pi-web-desktop/contracts/file-paths";
import type { GitFileStatus } from "@pi-web-desktop/contracts/git-changes";
import type { DroppedItem } from "@web/client/file-upload-client";
import { droppedItems } from "@web/platform/input/dropped-items";
import type { Translate } from "@pi-web-desktop/i18n/types";
import { errorMessage } from "@pi-web-desktop/contracts/errors";
import { buildAtMentionText } from "@pi-web-desktop/component-sdk/file-fuzzy";
import { FILE_ENTRY_DRAG_MIME, fileEntryDragData } from "@web/client/file-manage-client";
import type { HiddenReason, FileNode, OpenFileOptions } from "./explorer-types";
import { FileManageContext } from "./file-management";
import { InlineNameInput, NewFolderRow } from "./InlineNameInput";
import { fetchEntries, listingOnRefresh, allowOutsideLink } from "./directory";

// A folder hovered this long during a drag opens, so a deep target is reachable.
const DRAG_EXPAND_DELAY_MS = 600;

export function isSameOrInside(target: string, ancestor: string): boolean {
  const a = normalizeFilePathSlashes(target);
  const b = normalizeFilePathSlashes(ancestor).replace(/\/$/, "");
  return a === b || a.startsWith(`${b}/`);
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

import { useMemo, useState } from "react";
import { FolderIcon, getFileIcon } from "@pi-web-desktop/ui/FileIcons";
import { IconButton, PanelState, Toggle } from "@pi-web-desktop/ui/ui";
import { getFileName, getRelativeFilePath, normalizeFilePathSlashes } from "@pi-web-desktop/contracts/file-paths";
import type { GitFileStatus, GitStatusResponse } from "@pi-web-desktop/contracts/git-changes";
import type { Translate } from "@pi-web-desktop/i18n/types";
import { buildSearchTree, type SearchTreeNode } from "@web/workspace/files/explorer/search-tree";
import { loadChangesViewMode, saveChangesViewMode, type ChangesViewMode } from "@web/workspace/sidebar/sidebar-prefs";
import { FileActions, FileChevron, FileTree, FileTreeRow, GitStatusBadge } from "../files/explorer/FileTreeRows";
import type { SidebarMenuAnchor } from "../sidebar/SidebarMenu";

export function gitStatusMessage(status: GitStatusResponse | null | undefined) {
  if (status === undefined) return "files.loading";
  if (status === null) return "files.gitStatusFailed";
  if (!status.isGitRepository) return "files.notGitRepository";
  return status.files.length === 0 ? "files.gitClean" : null;
}

/**
 * A changed file as its row's menu acts on it, named as the tree names it: Git's
 * answer has a Windows path's backslashes, and a delete finds the file's open
 * tab and draft by this path.
 */
export function changedFileNode(status: Pick<GitFileStatus, "filePath">) {
  return { name: getFileName(status.filePath), fullPath: normalizeFilePathSlashes(status.filePath), isDir: false, size: 0 };
}

interface Props {
  cwd: string;
  status: GitStatusResponse | null | undefined;
  dedicated: boolean;
  collapsed: boolean;
  activeFilePath?: string;
  menuPath: string | null;
  mobile: boolean;
  onOpenFile: (path: string, name: string, options: { modeHint: "diff" }) => void;
  onAtMention?: (relativePath: string, isDir: boolean) => void;
  onMenu: (node: ReturnType<typeof changedFileNode>, anchor: SidebarMenuAnchor, opener: HTMLElement | null, change: GitFileStatus) => void;
  t: Translate;
}

function ChangeRow({ file, panel, depth }: { file: GitFileStatus; panel: Props; depth?: number }) {
  const { cwd, activeFilePath, menuPath, mobile, onMenu, onOpenFile, onAtMention, t } = panel;
  const node = changedFileNode(file);
  const relative = getRelativeFilePath(file.filePath, cwd);
  const directory = depth === undefined ? relative.slice(0, relative.lastIndexOf("/") + 1) : "";
  const openMenu = (anchor: SidebarMenuAnchor, opener: HTMLElement | null) => onMenu(node, anchor, opener, file);
  const menuOpen = menuPath === node.fullPath;
  return (
    <FileTreeRow
      depth={depth ?? 0}
      aria-current={activeFilePath === node.fullPath || undefined}
      onClick={() => onOpenFile(file.filePath, node.name, { modeHint: "diff" })}
      openMenu={openMenu}
      menuOpen={menuOpen}
      title={file.filePath}
    >
      {depth !== undefined && <FileChevron />}
      <span className="flex shrink-0">{getFileIcon(node.name, 14)}</span>
      <span className="flex min-w-0 flex-1" title={file.filePath}>
        {directory && <span className="truncate text-text-dim">{directory}</span>}
        <span className="max-w-full shrink-0 truncate">{node.name}</span>
      </span>
      <GitStatusBadge status={file} t={t} />
      <FileActions change openMenu={openMenu} menuOpen={menuOpen} mobile={mobile} t={t}
        onMention={onAtMention && (() => onAtMention(relative, false))} />
    </FileTreeRow>
  );
}

// Build and sort the directory tree only when the tree view is visible.
// The flat list retains Git's ordering, including staged renames.
function ChangesTree({ panel, files, collapsed, toggle }: {
  panel: Props;
  files: GitFileStatus[];
  collapsed: Set<string>;
  toggle: (path: string) => void;
}) {
  const { cwd } = panel;
  const { byPath, roots } = useMemo(() => {
    const byPath = new Map(files.map((file) => [
      normalizeFilePathSlashes(getRelativeFilePath(file.filePath, cwd)).replace(/^\/+/, ""), file,
    ]));
    return { byPath, roots: buildSearchTree([...byPath.keys()]) };
  }, [cwd, files]);

  function rows(nodes: SearchTreeNode[], depth: number): React.ReactNode {
    return nodes.map((node) => {
      if (!node.isDir) {
        const file = byPath.get(node.path);
        return file && <ChangeRow key={node.path} file={file} panel={panel} depth={depth} />;
      }
      const open = !collapsed.has(node.path);
      return (
        <div key={node.path} role="none">
          <FileTreeRow depth={depth} expanded={open} onClick={() => toggle(node.path)} title={node.path}>
            <FileChevron open={open} />
            <span className="flex shrink-0"><FolderIcon size={14} open={open} /></span>
            <span className="truncate">{node.name}</span>
          </FileTreeRow>
          {open && rows(node.children, depth + 1)}
        </div>
      );
    });
  }
  return rows(roots, 0);
}

export function GitChangesPanel(panel: Props) {
  const { status, dedicated, collapsed, t } = panel;
  const [mode, setMode] = useState<ChangesViewMode>(loadChangesViewMode);
  // Remember only explicit collapses. New folders open automatically on refresh.
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const toggle = (path: string) => setClosed((prev) => {
    const next = new Set(prev);
    if (!next.delete(path)) next.add(path);
    return next;
  });

  const notice = gitStatusMessage(status);
  if (notice && dedicated) {
    return <PanelState tone={status === undefined ? "loading" : status === null ? "error" : "muted"}>{t(notice)}</PanelState>;
  }
  if (collapsed || !status || notice) return null;

  const { files, additions, deletions } = status;
  const switchLabel = mode === "list" ? t("files.viewAsTree") : t("files.viewAsList");
  return (
    <div className="px-[var(--workspace-row-inset)] pb-0.5">
      <div role="group" aria-label={t("files.changeStats", { count: files.length, additions, deletions })}
        className="flex items-center gap-1.5 px-2 text-xs text-muted-foreground">
        <span className="truncate">{t("files.changedCount", { count: files.length })}</span>
        <span className="font-mono text-[var(--git-added)]">+{additions}</span>
        <span className="font-mono text-[var(--git-deleted)]">-{deletions}</span>
        <Toggle
          render={<IconButton className="file-tree-view-toggle ml-auto" />}
          title={switchLabel}
          aria-label={switchLabel}
          pressed={mode === "tree"}
          onPressedChange={(pressed) => {
            const next = pressed ? "tree" : "list";
            setMode(next);
            saveChangesViewMode(next);
          }}
        >
          <ChangesViewToggleIcon mode={mode} />
        </Toggle>
      </div>
      <FileTree label={t("files.tabChanges")}>
        {mode === "tree" ? (
          <ChangesTree panel={panel} files={files} collapsed={closed} toggle={toggle} />
        ) : (
          files.map((file) => <ChangeRow key={file.filePath} file={file} panel={panel} />)
        )}
      </FileTree>
    </div>
  );
}

function ChangesViewToggleIcon({ mode }: { mode: ChangesViewMode }) {
  if (mode === "tree") {
    // List icon: switching back to the flat list
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 6h13" /><path d="M8 12h13" /><path d="M8 18h13" />
        <path d="M3 6h.01" /><path d="M3 12h.01" /><path d="M3 18h.01" />
      </svg>
    );
  }
  // Tree icon: switching to the folder tree
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 3v12" /><path d="M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
      <path d="M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
      <path d="M18 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
      <path d="M9 12h6" /><path d="M12 12v3" />
    </svg>
  );
}

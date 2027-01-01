import { CopyIcon, DownloadIcon, FolderOpenIcon, FolderPlusIcon, MentionIcon, PencilIcon, TrashIcon } from "@pi-web-desktop/ui/SidebarIcons";
import type { SidebarMenuItem, SidebarMenuSelectEvent } from "../../sidebar/SidebarMenu";
import { getRelativeFilePath } from "@pi-web-desktop/contracts/file-paths";
import type { Translate } from "@pi-web-desktop/i18n/types";
import type { FileNode } from "./explorer-types";

interface BuildFileMenuItemsOptions {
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

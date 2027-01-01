import type { ReactNode } from "react";
import type { SidebarMenuEntry, SidebarMenuIcon } from "@web/workspace/sidebar/sidebar-menus";
import type { SidebarMenuItem } from "./SidebarMenu";
import {
  ArchiveIcon,
  ChevronIcon,
  DotIcon,
  DotOutlineIcon,
  FolderIcon,
  FolderOpenIcon,
  FileIcon,
  MessageIcon,
  CopyIcon,
  ForkIcon,
  OpenInNewTabIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  RestoreIcon,
  TrashIcon,
} from "@pi-web-desktop/ui/SidebarIcons";

// The menus' icons, by the name apps/web/src/workspace/sidebar/sidebar-menus.ts gives each item.
const MENU_ICONS: Record<SidebarMenuIcon, ReactNode> = {
  "open-new-tab": <OpenInNewTabIcon />,
  message: <MessageIcon />,
  copy: <CopyIcon />,
  pin: <PinIcon />,
  "pin-off": <PinOffIcon />,
  pencil: <PencilIcon />,
  fork: <ForkIcon />,
  "dot-outline": <DotOutlineIcon />,
  dot: <DotIcon />,
  archive: <ArchiveIcon />,
  restore: <RestoreIcon />,
  trash: <TrashIcon />,
  folder: <FolderIcon />,
  "folder-open": <FolderOpenIcon />,
  file: <FileIcon />,
  chevron: <ChevronIcon />,
  "chevron-up": <ChevronIcon className="sidebar-icon-up" />,
  "chevron-down": <ChevronIcon className="sidebar-icon-down" />,
};

export function withMenuIcons(entries: readonly SidebarMenuEntry[]): SidebarMenuItem[] {
  return entries.map((entry) => (entry.type === "item" ? { ...entry, icon: MENU_ICONS[entry.icon] } : entry));
}

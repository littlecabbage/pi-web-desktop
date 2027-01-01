import { createContext } from "react";
import type { SidebarMenuAnchor } from "../../sidebar/SidebarMenu";
import type { GitFileStatus } from "@pi-web-desktop/contracts/git-changes";
import type { FileNode } from "./explorer-types";

/** The explorer's create / rename / move / delete, shared with every row. */
export interface FileManageApi {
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

export const FileManageContext = createContext<FileManageApi | null>(null);

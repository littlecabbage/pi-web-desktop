import { createPiFiles } from "@pi-web-desktop/pi-runtime/files";
import { allowFileRoot, getAllowedFileRoots } from "./file-access";
import { getFileTreeHiddenReasons } from "./file-tree-visibility";
import { isFilePathReferencedBySession } from "./session-file-references";

export const workspaceFiles = createPiFiles({
  getAllowedRoots: getAllowedFileRoots,
  allowRoot: allowFileRoot,
  isReferenced: isFilePathReferencedBySession,
  hiddenReasons: getFileTreeHiddenReasons,
});

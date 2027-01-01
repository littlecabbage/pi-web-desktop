import { createPiFiles } from "@pi-web-desktop/pi-runtime/files";
import { allowFileRoot, getAllowedFileRoots } from "../../security/file-access.ts";
import { getFileTreeHiddenReasons } from "./file-tree-visibility.ts";
import { isFilePathReferencedBySession } from "../sessions/session-file-references.ts";

export const workspaceFiles = createPiFiles({
  getAllowedRoots: getAllowedFileRoots,
  allowRoot: allowFileRoot,
  isReferenced: isFilePathReferencedBySession,
  hiddenReasons: getFileTreeHiddenReasons,
});

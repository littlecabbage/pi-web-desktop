import { createFileRoots, type FileRootState } from "@pi-web-desktop/core/security/allowed-roots";
export { toSlashPath as normalizeSlashes } from "./paths";

// Route bundles and hot reloads share grants. Selecting a folder must not
// import the session reader, which itself uses the worktree registry.
declare global {
  var __piAllowedRootsCache: FileRootState["__piAllowedRootsCache"];
  var __piAdditionalAllowedRoots: FileRootState["__piAdditionalAllowedRoots"];
}

export const {
  allow: allowFileRoot,
  read: readFileRoots,
  additional: getAdditionalAllowedRoots,
} = createFileRoots(globalThis);

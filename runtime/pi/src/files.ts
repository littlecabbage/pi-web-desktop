import { withFileMutationQueue } from "@earendil-works/pi-coding-agent";
import { createFiles, type FileScope } from "@pi-web-desktop/core/files/operations";

// Bind the same per-file queue as pi's edit and write tools.
export function createPiFiles(scope: FileScope) {
  return createFiles(scope, withFileMutationQueue);
}

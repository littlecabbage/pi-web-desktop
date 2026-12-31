import { FileError } from "./error.ts";
import { checkLinkedDirectoryApproval } from "./linked-directory.ts";
import { createDirectory, deleteEntry, moveEntry, resolveManagedDirectory } from "./manage.ts";
import { readFile, type FileQuery, type FileReadScope } from "./read.ts";
import { writeEditedTextFile, type FileMutationQueue } from "./text-edit-write.ts";
import { checkUploads, uploadFiles, type Upload, type UploadConflictStrategy } from "./upload.ts";

export interface FileScope extends FileReadScope {
  allowRoot(directory: string): void;
}

type Change =
  | { type: "write"; text: unknown; base: unknown }
  | { type: "mkdir"; name: unknown }
  | { type: "move"; name: unknown; destination: string }
  | { type: "delete"; asFile: boolean };

export function createFiles(scope: FileScope, queue: FileMutationQueue) {
  return {
    read: (query: FileQuery) => readFile(query, scope),

    async allowLink(file: string, target: string) {
      const approval = checkLinkedDirectoryApproval(file, target, await scope.getAllowedRoots());
      if (!approval.ok) throw new FileError(approval.status, approval.error);
      if (!approval.alreadyAllowed) scope.allowRoot(approval.target);
      return { path: approval.target };
    },

    // Bind preflight and upload to one authorized directory before the
    // transport starts reading the potentially large multipart body.
    async uploads(file: string) {
      const directory = resolveManagedDirectory(file, await scope.getAllowedRoots());
      return {
        check: (paths: string[]) => checkUploads(directory, paths),
        write: (files: Upload[], paths: unknown[], strategy: UploadConflictStrategy) =>
          uploadFiles(directory, files, paths, strategy),
      };
    },

    async change(file: string, change: Change) {
      const roots = await scope.getAllowedRoots();
      switch (change.type) {
        case "write": return writeEditedTextFile(file, change.text, change.base, roots, queue);
        case "mkdir": return { path: await createDirectory(file, change.name, roots) };
        case "move": return { path: await moveEntry(file, change.destination, change.name, roots) };
        case "delete":
          await deleteEntry(file, roots, change.asFile);
          return { ok: true };
      }
    },
  };
}

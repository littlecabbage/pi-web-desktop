import fs from "node:fs";
import path from "node:path";
import { FileError } from "./error.ts";

export const UPLOAD_CONFLICT_STRATEGIES = ["error", "overwrite", "skip"] as const;
export type UploadConflictStrategy = typeof UPLOAD_CONFLICT_STRATEGIES[number];

const UPLOAD_CONFLICT_STRATEGY_SET = new Set<string>(UPLOAD_CONFLICT_STRATEGIES);

export interface UploadTargetInspection {
  conflicts: string[];
  nonReplaceable: string[];
}

export function parseUploadConflictStrategy(value: string | null): UploadConflictStrategy | null {
  const candidate = value ?? "error";
  return UPLOAD_CONFLICT_STRATEGY_SET.has(candidate)
    ? candidate as UploadConflictStrategy
    : null;
}

/**
 * `.git` is never listed, so nothing the explorer shows is it or inside it.
 * Matched as Git's own `is_ntfs_dotgit()` does, on every platform: a
 * case-insensitive disk and NTFS read `.GIT`, `.git.`, `.git::$INDEX_ALLOCATION`
 * (a stream after `:`) and the 8.3 short name `GIT~1` as the same folder.
 */
export function isGitName(name: string): boolean {
  return /^(?:\.git|git~1)[. ]*(?::|$)/i.test(name);
}

function invalidNameError(name: string): string | null {
  if (!name || name === "." || name === ".." || name.includes("\0")) {
    return `Invalid file name: ${name || "(empty)"}`;
  }
  return null;
}

export function validateUploadFileNames(fileNames: string[]): string | null {
  if (fileNames.length === 0) return "No files selected";

  const seen = new Set<string>();
  for (const fileName of fileNames) {
    const invalid = invalidNameError(fileName);
    if (invalid) return invalid;
    if (fileName.includes("/") || fileName.includes("\\") || path.basename(fileName) !== fileName) {
      return `File names must not contain a path: ${fileName}`;
    }
    if (process.platform === "win32" && fileName.includes(":")) {
      return `Invalid file name: ${fileName}`;
    }
    if (seen.has(fileName)) return `Duplicate file name in upload: ${fileName}`;
    seen.add(fileName);
  }

  return null;
}

/**
 * Checks each file's path inside the upload folder: relative, `/`-separated,
 * no empty, `.` or `..` segment, no `.git`. A path that is also another one's
 * folder is refused, since one of the two could never be written.
 */
export function validateUploadPaths(paths: string[]): string | null {
  if (paths.length === 0) return "No files selected";

  const seen = new Set<string>();
  const folders = new Set<string>();
  for (const uploadPath of paths) {
    if (uploadPath.startsWith("/") || uploadPath.includes("\\") || path.win32.isAbsolute(uploadPath)) {
      return `Upload paths must be relative: ${uploadPath}`;
    }
    const segments = uploadPath.split("/");
    for (const segment of segments) {
      const invalid = invalidNameError(segment);
      if (invalid) return `${invalid} in ${uploadPath || "(empty)"}`;
      if (isGitName(segment)) return `Cannot upload into .git: ${uploadPath}`;
      // A drive (`C:`), NTFS stream (`name:stream`), or anything else the platform reads as more than a name.
      if (path.basename(segment) !== segment || (process.platform === "win32" && segment.includes(":"))) {
        return `Invalid file name: ${segment} in ${uploadPath}`;
      }
    }
    if (seen.has(uploadPath)) return `Duplicate file name in upload: ${uploadPath}`;
    seen.add(uploadPath);
    for (let index = 1; index < segments.length; index += 1) folders.add(segments.slice(0, index).join("/"));
  }
  for (const uploadPath of paths) {
    if (folders.has(uploadPath)) return `${uploadPath} is both a file and a folder in the upload`;
  }

  return null;
}

function lstatOrNull(target: string): fs.Stats | null {
  try {
    return fs.lstatSync(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/**
 * Where a file of the upload goes. Its folders are looked at one segment at
 * a time with `lstat`, so a link on the way is seen and never followed.
 * @returns The destination, or null when a folder on the way is missing (nothing there yet)
 *   or is not a real folder (the write will be refused)
 */
function existingDestination(directory: string, uploadPath: string): string | null {
  const segments = uploadPath.split("/");
  let current = directory;
  for (const segment of segments.slice(0, -1)) {
    current = path.join(current, segment);
    const stat = lstatOrNull(current);
    if (!stat || !stat.isDirectory() || stat.isSymbolicLink()) return null;
  }
  return path.join(current, segments[segments.length - 1]);
}

export function inspectUploadTargets(directory: string, uploadPaths: string[]): UploadTargetInspection {
  const conflicts: string[] = [];
  const nonReplaceable: string[] = [];

  for (const uploadPath of uploadPaths) {
    const destination = existingDestination(directory, uploadPath);
    const stat = destination ? lstatOrNull(destination) : null;
    if (!stat) continue;

    conflicts.push(uploadPath);
    if (!stat.isFile() || stat.isSymbolicLink()) nonReplaceable.push(uploadPath);
  }

  return { conflicts, nonReplaceable };
}

/**
 * Creates the folders of one uploaded file's path inside the upload folder,
 * one segment at a time, and returns the file's destination. A segment that
 * is a file or a link is refused rather than followed, so a link inside the
 * project cannot send the write outside the allowed roots. Synchronous, so
 * nothing runs between a segment's check and the next one.
 */
export function prepareUploadDestination(directory: string, uploadPath: string): string {
  const segments = uploadPath.split("/");
  let current = directory;
  for (let index = 0; index < segments.length - 1; index += 1) {
    current = path.join(current, segments[index]);
    let stat = lstatOrNull(current);
    if (!stat) {
      try {
        fs.mkdirSync(current);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
      stat = fs.lstatSync(current);
    }
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      throw new Error(`${segments.slice(0, index + 1).join("/")} is not a folder`);
    }
  }
  return path.join(current, segments[segments.length - 1]);
}

function replaceableMode(destination: string, stat: fs.Stats): number {
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new Error("Cannot replace a directory or symbolic link");
  }
  return stat.mode & 0o777;
}

// A private directory beside the destination keeps the rename on the same
// filesystem and gives us ownership of the staging file, even on write failure.
function stagingDirectoryPrefix(destination: string): string {
  return path.join(path.dirname(destination), ".pi-upload-");
}

/** Keep the old entry intact until its complete replacement can be renamed over it. */
export async function replaceFileContents(destination: string, bytes: Buffer): Promise<void> {
  const mode = replaceableMode(destination, await fs.promises.lstat(destination));
  const stagingDirectory = await fs.promises.mkdtemp(stagingDirectoryPrefix(destination));
  const stagingFile = path.join(stagingDirectory, "upload");
  try {
    await fs.promises.writeFile(stagingFile, bytes, { flag: "wx", mode });
    await fs.promises.chmod(stagingFile, mode);
    // The destination may have changed since the multipart upload was inspected.
    // Check and rename synchronously so nothing runs between the two.
    replaceableMode(destination, fs.lstatSync(destination));
    fs.renameSync(stagingFile, destination);
  } finally {
    await fs.promises.rm(stagingDirectory, { recursive: true, force: true });
  }
}

/**
 * `replaceFileContents()` with nothing awaited, for the file viewer's save
 * (`core/src/files/text-edit-write.ts`): its caller authorizes the path just before, so
 * the staging folder, the staging file and the rename all go to the folder
 * that check saw. `beforeRename` may throw to leave the file as it is.
 * Uploads keep the async one: a 100 MB file written synchronously would stall
 * the server, while a save is at most a few MB.
 */
export function replaceFileContentsSync(destination: string, bytes: Buffer, beforeRename?: () => void): void {
  const mode = replaceableMode(destination, fs.lstatSync(destination));
  const stagingDirectory = fs.mkdtempSync(stagingDirectoryPrefix(destination));
  const stagingFile = path.join(stagingDirectory, "upload");
  try {
    fs.writeFileSync(stagingFile, bytes, { flag: "wx", mode });
    fs.chmodSync(stagingFile, mode);
    replaceableMode(destination, fs.lstatSync(destination));
    beforeRename?.();
    fs.renameSync(stagingFile, destination);
  } finally {
    fs.rmSync(stagingDirectory, { recursive: true, force: true });
  }
}

export interface Upload {
  name: string;
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export const MAX_UPLOAD_TOTAL_BYTES = 100 * 1024 * 1024;

export function checkUploads(directory: string, paths: string[]) {
  const error = validateUploadPaths(paths);
  if (error) throw new FileError(400, error);
  return inspectUploadTargets(directory, paths);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function uploadFiles(
  directory: string, files: Upload[], paths: unknown[], strategy: UploadConflictStrategy,
) {
  if (files.reduce((total, file) => total + file.size, 0) > MAX_UPLOAD_TOTAL_BYTES) {
    throw new FileError(413, "Uploads must total 100MB or less");
  }
  let uploadPaths: string[];
  if (!paths.length) uploadPaths = files.map(file => file.name);
  else if (paths.length === files.length && paths.every(item => typeof item === "string")) uploadPaths = paths;
  else throw new FileError(400, "paths must name each file");
  const inspection = checkUploads(directory, uploadPaths);
  if (strategy === "error" && inspection.conflicts.length) {
    return { error: "One or more files already exist", ...inspection };
  }

  const conflictSet = new Set(inspection.conflicts);
  const nonReplaceableSet = new Set(inspection.nonReplaceable);
  const uploaded: string[] = [];
  const skipped: string[] = [];
  const errors: Array<{ name: string; error: string }> = [];
  // Files this upload wrote, by device and inode: on a case-insensitive disk
  // `a.txt` and `A.txt` are one file, and the second never replaces the first.
  const written = new Set<string>();
  // A name gone since the check has no key: it is written again, as before.
  const fileKey = (target: string): string | undefined => {
    try {
      const stat = fs.lstatSync(target);
      return `${stat.dev}:${stat.ino}`;
    } catch {
      return undefined;
    }
  };

  for (const [index, file] of files.entries()) {
    const uploadPath = uploadPaths[index];
    if (conflictSet.has(uploadPath) && strategy === "skip") {
      skipped.push(uploadPath);
      continue;
    }
    if (conflictSet.has(uploadPath) && nonReplaceableSet.has(uploadPath)) {
      errors.push({ name: uploadPath, error: "Cannot replace a directory or symbolic link" });
      continue;
    }

    let bytes: Buffer;
    try {
      bytes = Buffer.from(await file.arrayBuffer());
    } catch (error) {
      errors.push({ name: uploadPath, error: errorMessage(error) });
      continue;
    }

    try {
      const destination = prepareUploadDestination(directory, uploadPath);
      // Async writes: a 100MB file written synchronously would stall every
      // stream and request this process serves until the disk catches up.
      // `wx` refuses whatever appeared there since, a link included.
      if (conflictSet.has(uploadPath)) {
        const key = fileKey(destination);
        if (key && written.has(key)) {
          throw Object.assign(new Error("Already exists"), { code: "EEXIST" });
        }
        await replaceFileContents(destination, bytes);
      } else {
        await fs.promises.writeFile(destination, bytes, { flag: "wx" });
      }
      const key = fileKey(destination);
      if (key) written.add(key);
      uploaded.push(uploadPath);
    } catch (error) {
      // Something took the name since the check, or another file of this
      // upload did on a case-insensitive disk (`A/x` and `a/x`): said
      // without the errno text, which carries the server's absolute path.
      const exists = (error as NodeJS.ErrnoException).code === "EEXIST";
      errors.push({ name: uploadPath, error: exists ? "Already exists" : errorMessage(error) });
    }
  }

  return { uploaded, skipped, errors };
}

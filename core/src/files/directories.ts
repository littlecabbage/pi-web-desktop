import { statSync } from "node:fs";
import { mkdir, readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { compareFileNames } from "@pi-web-desktop/contracts/file-names";

export interface BrowsableDirectory {
  name: string;
  path: string;
}

export function shouldShowWindowsDrivePicker(
  directory?: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  return platform === "win32" && !directory;
}

export function getWindowsDriveCandidates(): BrowsableDirectory[] {
  return "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((letter) => ({
    name: `${letter}:`,
    path: `${letter}:\\`,
  }));
}

export async function listWindowsDrives(): Promise<BrowsableDirectory[]> {
  const candidates = await Promise.all(getWindowsDriveCandidates().map(async (drive) => {
    try {
      const driveStat = await stat(drive.path);
      return driveStat.isDirectory() ? drive : null;
    } catch {
      return null;
    }
  }));

  return candidates.filter((drive): drive is BrowsableDirectory => drive !== null);
}

/** `~/x`, and on Windows also `~\x`, names x in the home folder. */
export function isHomeRelative(directory: string, platform: NodeJS.Platform = process.platform): boolean {
  return directory.startsWith("~/") || (platform === "win32" && directory.startsWith("~\\"));
}

export function getParentDirectory(directory: string): string | null {
  const pathApi = /^[a-zA-Z]:[\\/]/.test(directory) || directory.startsWith("\\\\")
    ? path.win32
    : path.posix;
  const normalized = pathApi.normalize(directory);
  const parent = pathApi.dirname(normalized);
  return parent === normalized ? null : parent;
}

export function isValidDirectoryName(name: string): boolean {
  return Boolean(name) && name !== "." && name !== ".." && !/[\\/\0]/.test(name);
}

export async function listDirectories(directory: string): Promise<BrowsableDirectory[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  // 忽略损坏、不可访问或不指向目录的符号链接。
  const candidates = await Promise.all(entries.map(async (entry) => {
    if (entry.isDirectory()) {
      return { name: entry.name, path: path.join(directory, entry.name) };
    }
    if (!entry.isSymbolicLink()) return null;

    try {
      const entryPath = path.join(directory, entry.name);
      const realEntryPath = await realpath(entryPath);
      const entryStat = await stat(realEntryPath);
      if (!entryStat.isDirectory()) return null;
      return { name: entry.name, path: entryPath };
    } catch {
      return null;
    }
  }));

  // Hidden folders last: a home folder has dozens, and the projects stood below them all.
  const isHidden = (entry: BrowsableDirectory) => Number(entry.name.startsWith("."));
  return candidates
    .filter((entry): entry is BrowsableDirectory => entry !== null)
    .sort((left, right) => isHidden(left) - isHidden(right) || compareFileNames(left.name, right.name));
}

export class DirectoryInputError extends Error {}

interface DirectorySelection {
  allowFileRoot(root: string): void;
  resolveProject(cwd: string): Promise<{ projectRoot: string }>;
}

export function createDirectoryBrowser(runtimeHome: () => string) {
  function getBrowseStartDirectory(directory?: string): string {
    return directory || runtimeHome();
  }

  function normalizeDirectory(directory: string): string {
    if (directory === "~") return runtimeHome();
    if (isHomeRelative(directory)) return path.resolve(runtimeHome(), directory.slice(2));
    return path.resolve(directory);
  }

  async function resolveDirectory(directory: string): Promise<string> {
    return realpath(normalizeDirectory(directory));
  }

  async function createDirectory(parentDirectory: string, name: string): Promise<string> {
    const directoryName = name.trim();
    if (!isValidDirectoryName(directoryName)) {
      throw new DirectoryInputError("Directory name must be a single folder name");
    }

    const resolvedParent = await resolveDirectory(parentDirectory);
    const parentStat = await stat(resolvedParent);
    if (!parentStat.isDirectory()) throw new DirectoryInputError("Parent path is not a directory");

    const createdPath = path.join(resolvedParent, directoryName);
    await mkdir(createdPath);
    return realpath(createdPath);
  }

  async function browseDirectory(requested?: string) {
    if (shouldShowWindowsDrivePicker(requested)) {
      return { path: "", parentPath: null, drives: await listWindowsDrives(), directories: [] };
    }
    const candidate = getBrowseStartDirectory(requested);
    const resolved = await resolveDirectory(candidate).catch(() => null);
    if (!resolved) return null;
    if (!(await stat(resolved)).isDirectory()) throw new DirectoryInputError("Path is not a directory");
    return { path: resolved, parentPath: getParentDirectory(resolved), directories: await listDirectories(resolved) };
  }

  // Browsing and creating folders never receive grant authority. Only an
  // explicit selection adds a root, keeping the exact spelling of an absolute cwd.
  async function selectDirectory(input: string, selection: DirectorySelection) {
    const cwd = path.isAbsolute(input) ? input : normalizeDirectory(input);
    let stat;
    try {
      stat = statSync(cwd);
    } catch (error) {
      // The page forgets a missing folder, but keeps an unreadable one.
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ENOTDIR") return null;
      throw new DirectoryInputError(error instanceof Error ? error.message : String(error));
    }
    if (!stat.isDirectory()) throw new DirectoryInputError(`Path is not a directory: ${input}`);
    selection.allowFileRoot(cwd);
    const { projectRoot } = await selection.resolveProject(cwd);
    return { cwd, projectRoot };
  }

  return { getBrowseStartDirectory, normalizeDirectory, resolveDirectory, createDirectory, browseDirectory, selectDirectory };
}

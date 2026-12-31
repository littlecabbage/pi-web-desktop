import { lstatSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { isWindowsAbsolutePath } from "@pi-web-desktop/contracts/paths";
import { hasParentDirectorySegment, isExistingPathWithinRoots, isPathWithinRoots } from "../security/path-security.ts";

export interface GitReadScope {
  getAllowedRoots(): Promise<ReadonlySet<string>>;
  readOnlyGitEnvironment(): NodeJS.ProcessEnv;
}

type Refusal = { status: 400 | 403 | 404; body: { error: string } };
export type GitReadResult<T> = { status: 200; body: T } | Refusal;

function absolute(value: string | null | undefined): value is string {
  return !!value && (value.startsWith("/") || isWindowsAbsolutePath(value));
}

// History and status distinguish an absent directory from a non-directory,
// but only after checking that the requested name falls under an allowed root.
export async function authorizeGitDirectory(
  cwd: string | null | undefined,
  scope: GitReadScope,
  signal?: AbortSignal,
): Promise<{ cwd: string } | Refusal> {
  signal?.throwIfAborted();
  if (!absolute(cwd)) return { status: 400, body: { error: "cwd must be an absolute path" } };
  const roots = await scope.getAllowedRoots();
  signal?.throwIfAborted();
  if (!isPathWithinRoots(cwd, roots)) return { status: 403, body: { error: "Access denied" } };
  let entry;
  try {
    entry = statSync(cwd);
  } catch {
    return { status: 404, body: { error: "Directory not found" } };
  }
  if (!entry.isDirectory()) return { status: 400, body: { error: "Not a directory" } };
  if (!isExistingPathWithinRoots(cwd, roots)) return { status: 403, body: { error: "Access denied" } };
  return { cwd };
}

function isDiffPathAllowed(filePath: string, roots: ReadonlySet<string>): boolean {
  if (hasParentDirectorySegment(filePath)) return false;
  // For a deletion only ENOENT permits walking up. A dangling link still
  // exists as a directory entry and must fail the real-path check itself.
  let candidate = filePath;
  while (isPathWithinRoots(candidate, roots)) {
    try {
      lstatSync(candidate);
      return isExistingPathWithinRoots(candidate, roots);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") return false;
    }
    const parent = dirname(candidate);
    if (parent === candidate) return false;
    candidate = parent;
  }
  return false;
}

export async function authorizeGitDiff(
  cwd: string | null | undefined,
  path: string | null | undefined,
  scope: GitReadScope,
  signal?: AbortSignal,
): Promise<{ cwd: string; path: string } | Refusal> {
  signal?.throwIfAborted();
  if (!absolute(cwd)) return { status: 400, body: { error: "cwd must be an absolute path" } };
  if (!absolute(path)) return { status: 400, body: { error: "path must be an absolute path" } };
  const roots = await scope.getAllowedRoots();
  signal?.throwIfAborted();
  // Unlike status, a diff treats an absent cwd as denied.
  if (!isPathWithinRoots(cwd, roots) || !isPathWithinRoots(path, roots)
      || !isExistingPathWithinRoots(cwd, roots) || !isDiffPathAllowed(path, roots)) {
    return { status: 403, body: { error: "Access denied" } };
  }
  return { cwd, path };
}

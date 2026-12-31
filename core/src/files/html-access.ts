import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { hasWindowsStreamSegment, isPathWithinRoots, resolveRealRoots } from "../security/path-security.ts";

function realHome(): string | null {
  try {
    return fs.realpathSync(os.homedir());
  } catch {
    return null;
  }
}

/**
 * The deepest allowed root holding the (canonical) file, canonical too. A root
 * holding the home folder gives way to the file's own folder, and to no grant
 * when that holds home too.
 */
export function htmlPreviewRoot(realFile: string, allowedRoots: Set<string>, home = realHome()): string | null {
  let best: string | null = null;
  for (const realRoot of resolveRealRoots(allowedRoots)) {
    if (!isPathWithinRoots(realFile, new Set([realRoot]))) continue;
    if (best === null || realRoot.length > best.length) best = realRoot;
  }
  const holdsHome = (folder: string) => home !== null && isPathWithinRoots(home, new Set([folder]));
  if (best === null || !holdsHome(best)) return best;
  const own = path.dirname(realFile);
  return holdsHome(own) ? null : own;
}

export function relativeSegments(root: string, target: string): string[] {
  const relative = path.relative(root, target);
  return relative ? relative.split(path.sep) : [];
}

function sameSegment(a: string, b: string): boolean {
  return process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}

/**
 * Whether a path below the root names a dot entry the grant does not cover.
 * Inside the HTML file's own folder, the dot folders on the way to it are
 * covered (a report written to `.pi/out/` loads its own `style.css`); outside
 * it they are not (`.pi/mcp.json` beside it, `~/.pi/agent/auth.json` above a
 * package's docs page), any other dot segment never is, and `.git` never is.
 */
function isHiddenBelowRoot(segments: string[], entrySegments: string[]): boolean {
  let shared = 0;
  while (
    shared < segments.length
    && shared < entrySegments.length
    && sameSegment(segments[shared], entrySegments[shared])
  ) shared++;
  const inEntryDir = shared === entrySegments.length;
  return segments.some((segment, index) =>
    segment.toLowerCase() === ".git" || (segment.startsWith(".") && !(inEntryDir && index < shared)),
  );
}

/**
 * The canonical file a preview request names, or null when the grant does not
 * cover it: a `..`, an empty or separator-bearing segment, a dot entry, or a
 * link that leads out of the root.
 */
export function resolveHtmlPreviewFile(grant: { root: string; entryDir: string }, segments: string[]): string | null {
  if (segments.length === 0) return null;
  for (const segment of segments) {
    if (!segment || segment === "." || segment === ".." || /[\\/\0]/.test(segment)) return null;
  }
  const lexical = path.join(grant.root, ...segments);
  if (hasWindowsStreamSegment(lexical)) return null;
  const entrySegments = relativeSegments(grant.root, grant.entryDir);
  if (isHiddenBelowRoot(segments, entrySegments)) return null;
  let real: string;
  try {
    real = fs.realpathSync(lexical);
  } catch {
    return null;
  }
  if (!isPathWithinRoots(real, new Set([grant.root]))) return null;
  if (isHiddenBelowRoot(relativeSegments(grant.root, real), entrySegments)) return null;
  return real;
}

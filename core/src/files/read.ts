import fs from "node:fs";
import path from "node:path";
import { compareFileNames } from "@pi-web-desktop/contracts/file-names";
import { languageOfFile } from "@pi-web-desktop/contracts/file-languages";
import {
  type FileTreeHiddenReason, DOCX_PREVIEW_MAX_BYTES, IMAGE_PREVIEW_MAX_BYTES, documentPreviewKind,
  getAudioMime, getDocumentMime, getFileExt, getImageMime, getVideoMime,
} from "@pi-web-desktop/contracts/file-types";
import { hasParentDirectorySegment, isExistingPathWithinRoots, isPathWithinRoots } from "../security/path-security.ts";
import { resolveDirentIsDirectory } from "./dirent.ts";
import { FileError } from "./error.ts";
import { htmlPreviewRoot } from "./html-access.ts";
import { withOutsideLinkTargets } from "./linked-directory.ts";
import { resolveEditableFile } from "./text-edit-write.ts";
import { readTextPreviewChunk } from "./text-preview.ts";

export interface FileQuery {
  filePath: string;
  type: string;
  sessionId?: string | null;
  showHidden?: boolean;
  offset?: string | null;
}

export interface FileReadScope {
  getAllowedRoots(): Promise<Set<string>>;
  isReferenced(file: string, sessionId: string | null): Promise<boolean>;
  hiddenReasons(directory: string, names: string[]): Promise<(name: string) => FileTreeHiddenReason | null>;
}

const types = new Set(["list", "read", "download", "meta", "preview", "watch", "html-preview"]);

async function list(directory: string, roots: Set<string>, showHidden: boolean, scope: FileReadScope) {
  const dirents = fs.readdirSync(directory, { withFileTypes: true });
  const hiddenReason = await scope.hiddenReasons(directory, dirents.map(d => d.name));
  const entries = dirents.flatMap(d => {
    const hidden = hiddenReason(d.name);
    if (hidden === "always" || (hidden && !showHidden)) return [];
    const isDir = resolveDirentIsDirectory(d, path.join(directory, d.name));
    if (isDir === null) return [];
    const entry = { name: d.name, isDir, size: 0, modified: "" };
    return [hidden ? { ...entry, hidden } : entry];
  }).sort((a, b) => a.isDir === b.isDir ? compareFileNames(a.name, b.name) : a.isDir ? -1 : 1);
  return { entries: withOutsideLinkTargets(directory, entries, dirents, roots), path: directory };
}

function textPreview(file: string, stat: fs.Stats, raw: FileQuery["offset"], roots: Set<string>) {
  const offset = Number(raw ?? 0);
  if ((raw != null && !/^\d+$/.test(raw)) || !Number.isSafeInteger(offset) || offset > stat.size) {
    throw new FileError(400, "Invalid text preview offset");
  }
  const chunk = readTextPreviewChunk(file, stat.size, offset);
  if (chunk.edit?.editable) {
    try {
      resolveEditableFile(file, roots);
    } catch {
      chunk.edit = { editable: false, reason: "access" };
    }
  }
  return { ...chunk, language: languageOfFile(file), size: stat.size, mtime: stat.mtime.toISOString() };
}

export async function readFile(query: FileQuery, scope: FileReadScope) {
  const { filePath, type } = query;
  // Check the original spelling even for a session reference. Filesystem
  // traversal applies ".." after following links, unlike path.resolve().
  if (hasParentDirectorySegment(filePath)) throw new FileError(403, "Access denied");
  if (!types.has(type)) throw new FileError(400, "Invalid file request type");
  const roots = await scope.getAllowedRoots();
  const inRoot = isPathWithinRoots(filePath, roots);
  if (!inRoot && (type === "list" || !await scope.isReferenced(filePath, query.sessionId ?? null))) {
    throw new FileError(403, "Access denied");
  }

  let stat: fs.Stats | undefined;
  try {
    stat = fs.statSync(filePath);
  } catch {
    if (type !== "watch") throw new FileError(404, "Not found");
  }
  // Watches survive a deletion. Authorize the directory that will be watched.
  if (inRoot && !isExistingPathWithinRoots(stat ? filePath : path.dirname(filePath), roots)) {
    throw new FileError(403, "Access denied");
  }
  if (type === "list") {
    if (!stat?.isDirectory()) throw new FileError(400, "Not a directory");
    return { kind: "json", body: await list(filePath, roots, !!query.showHidden, scope) } as const;
  }
  if (type === "watch") {
    if (stat && !stat.isFile()) throw new FileError(400, "Not a file");
    return { kind: "watch", stat } as const;
  }
  if (type === "html-preview") {
    // A reference to one file cannot grant its page access to siblings.
    if (!inRoot) throw new FileError(403, "Access denied");
    if (!stat?.isFile() || languageOfFile(filePath) !== "html") throw new FileError(400, "Not an HTML file");
    const realFile = fs.realpathSync(filePath);
    const root = htmlPreviewRoot(realFile, roots);
    if (!root) throw new FileError(403, "Access denied");
    return { kind: "html", realFile, root } as const;
  }
  if (!stat?.isFile()) throw new FileError(400, "Not a file");
  if (type === "preview") {
    if (getFileExt(filePath) !== "docx") throw new FileError(400, "Preview not available for this file type");
    if (stat.size > DOCX_PREVIEW_MAX_BYTES) throw new FileError(413, "DOCX too large for preview (>10MB)");
    return { kind: "docx" } as const;
  }

  const image = getImageMime(filePath);
  const mime = image || getAudioMime(filePath) || getVideoMime(filePath) || getDocumentMime(filePath);
  if (type === "meta") {
    return { kind: "json", body: {
      size: stat.size, mtime: stat.mtime.toISOString(), language: languageOfFile(filePath),
      mime: mime || "text/plain", previewKind: documentPreviewKind(filePath),
    } } as const;
  }
  if (type === "download") {
    return { kind: "stream", stat, mime: mime || "application/octet-stream", download: true } as const;
  }
  if (image && stat.size > IMAGE_PREVIEW_MAX_BYTES) throw new FileError(413, "Image too large (>10MB)");
  if (mime) return { kind: "stream", stat, mime, download: false } as const;
  return { kind: "json", body: textPreview(filePath, stat, query.offset, roots) } as const;
}

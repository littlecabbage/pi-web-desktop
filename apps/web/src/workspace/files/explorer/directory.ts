import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import { encodeFilePathForApi, joinFilePath } from "@pi-web-desktop/contracts/file-paths";
import type { FileEntry, FileNode } from "./explorer-types";

async function responseError(res: Response, fallback: string): Promise<Error> {
  let message = `${fallback} (HTTP ${res.status})`;
  try {
    const data = await res.json() as { error?: string };
    if (data.error) message = data.error;
  } catch {
    // ignore non-JSON error bodies
  }
  return new Error(message);
}

export async function fetchEntries(dirPath: string, showHidden = false): Promise<FileNode[]> {
  const encoded = encodeFilePathForApi(dirPath);
  const res = await fetch(`/api/files/${encoded}?type=list${showHidden ? "&hidden=1" : ""}`);
  if (!res.ok) throw await responseError(res, "Failed to load files");
  const data = await res.json() as { entries?: FileEntry[] };
  return (data.entries ?? []).map((e) => ({
    name: e.name,
    fullPath: joinFilePath(dirPath, e.name),
    isDir: e.isDir,
    size: e.size,
    children: e.isDir ? [] : undefined,
    loaded: !e.isDir,
    outsideLinkTarget: e.outsideLinkTarget,
    outsideLinkEncloses: e.outsideLinkEncloses,
    hidden: e.hidden,
  }));
}

/**
 * What a tree refresh does to a folder's listing: an open folder lists again,
 * a collapsed one forgets it and lists when next opened (a file dropped onto
 * its row). An open folder whose listing failed asks again too, as the network
 * may be back; one never listed has nothing to refresh.
 */
export function listingOnRefresh(folder: { open: boolean; loaded: boolean; loading: boolean; failed: boolean }): "list" | "forget" | null {
  if (folder.loaded) return folder.open ? "list" : "forget";
  return folder.open && folder.failed && !folder.loading ? "list" : null;
}

// Sends the target the operator was shown, so a link pointed elsewhere since
// the listing is refused instead of granting a directory nobody looked at.
export async function allowOutsideLink(linkPath: string, target: string): Promise<void> {
  const res = await fetch(`/api/files/${encodeFilePathForApi(linkPath)}?type=allow-link`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target }),
  });
  if (!res.ok) throw await responseError(res, "Failed to allow the linked folder");
}

import { isWindowsAbsolutePath, toSlashPath } from "@pi-web-desktop/core/security/paths";
export * from "@pi-web-desktop/core/security/paths";

/** Rebuild an absolute filesystem path from Next.js catch-all route segments. */
export function filePathFromApiSegments(segments: string[]): string {
  const joined = segments.join("/");
  const slashJoined = toSlashPath(joined);
  if (/^[a-zA-Z]:$/.test(slashJoined)) return `${slashJoined}/`;
  if (isWindowsAbsolutePath(slashJoined)) return slashJoined;
  return "/" + joined.replace(/^\/+/, "");
}

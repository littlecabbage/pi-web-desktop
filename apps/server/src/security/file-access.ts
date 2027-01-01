import { readFileRoots } from "@pi-web-desktop/core/security/workspace-roots";
import { isExistingPathWithinRoots } from "@pi-web-desktop/core/security/path-security";
import { listAllSessions } from "@pi-web-desktop/pi-runtime/sessions/session-reader";
export { allowFileRoot, normalizeSlashes } from "@pi-web-desktop/core/security/workspace-roots";
export { isWindowsAbsolutePath } from "@pi-web-desktop/core/security/paths";
export {
  isPathWithinRoots as isFilePathAllowed,
  isExistingPathWithinRoots as isExistingFilePathAllowed,
} from "@pi-web-desktop/core/security/path-security";

export function getAllowedFileRoots(): Promise<Set<string>> {
  return readFileRoots(listAllSessions);
}

/**
 * The answer that refuses a request's project folder: 400 without one, 403
 * when it is outside the folders Pi Web may read. Undefined when allowed.
 */
export async function cwdAccessRefusal(cwd: string | null | undefined): Promise<Response | undefined> {
  if (!cwd) return Response.json({ error: "cwd required" }, { status: 400 });
  if (!isExistingPathWithinRoots(cwd, await getAllowedFileRoots())) return Response.json({ error: "Access denied" }, { status: 403 });
  return undefined;
}

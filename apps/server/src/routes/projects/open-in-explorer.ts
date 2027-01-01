import { peerAddresses } from "../../http/peer.ts";
import { stat } from "fs/promises";
import { resolve } from "path";
import { getAllowedFileRoots, isExistingFilePathAllowed } from "../../security/file-access.ts";
import { fileManagerPlatform, isFileManagerSupported, isLoopbackHost, launchFileManager } from "../../services/files/open-in-file-manager.ts";
import { errorMessage } from "@pi-web-desktop/contracts/errors";

function isLocal(request: Request) {
  if (!isLoopbackHost(request.headers.get("host"))) return false;
  const peer = peerAddresses.get(request);
  // A request may supply a chain of forwarded addresses. Any non-local hop
  // forbids raising a native window, even if a relay rewrote Host.
  const values = [peer, request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"), request.headers.get("x-forwarded-host")];
  return !request.headers.has("forwarded") && values.every(value => value == null || value.split(",").every(part => {
    const address = part.trim().replace(/^::ffff:/i, "");
    return address === "::1" || isLoopbackHost(address);
  }));
}

/** Whether this request may raise a file-manager window on the server. */
function availabilityFor(request: Request): { supported: boolean; reason: string | null } {
  if (!isLocal(request)) return { supported: false, reason: "remote" };
  if (!isFileManagerSupported(process.platform)) return { supported: false, reason: "unsupported-platform" };
  return { supported: true, reason: null };
}

/** Lets the sidebar pick the button label and disable it when unavailable. */
export async function GET(request: Request) {
  const { supported, reason } = availabilityFor(request);
  // Under WSL this is "win32": Explorer answers, so the button names it.
  return Response.json({ supported, reason, platform: fileManagerPlatform() });
}

/**
 * `{ cwd }` opens the session workspace in the OS file manager; `{ reveal }`
 * shows a file or folder selected in its folder (a file row's menu).
 */
export async function POST(request: Request) {
  try {
    const { supported, reason } = availabilityFor(request);
    if (!supported) {
      return Response.json({ error: reason }, { status: 403 });
    }

    const body = await request.json() as { cwd?: unknown; reveal?: unknown };
    const reveal = typeof body.reveal === "string" && body.reveal.trim() !== "";
    const requested = reveal ? body.reveal : body.cwd;
    if (typeof requested !== "string" || !requested.trim()) {
      return Response.json({ error: "cwd-required" }, { status: 400 });
    }
    const target = resolve(requested);
    // Authorize before touching the path, so a location outside the allowed
    // roots answers 403 whether or not it exists.
    const roots = await getAllowedFileRoots();
    if (!isExistingFilePathAllowed(target, roots)) {
      return Response.json({ error: "access-denied" }, { status: 403 });
    }
    const isDirectory = (await stat(target)).isDirectory();
    if (!reveal && !isDirectory) {
      return Response.json({ error: "not-a-directory" }, { status: 400 });
    }

    await launchFileManager(target, process.platform, process.env, reveal);
    return Response.json({ opened: true });
  } catch (error) {
    return Response.json({ error: errorMessage(error) }, { status: 500 });
  }
}

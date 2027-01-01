import { parseQueueModeUpdate } from "@pi-web-desktop/core/config/queue-modes";
import { readQueueModes, writeQueueModes } from "@pi-web-desktop/pi-runtime/tools/queue-settings";
import { hasJsonContentType, isApiRequestAllowed } from "../../security/request-security.ts";
import { errorMessage } from "@pi-web-desktop/contracts/errors";
import { applyQueueModesToLiveSessions } from "../../services/agent/rpc-manager.ts";

function errorResponse(error: unknown) {
  return Response.json({ error: errorMessage(error) }, { status: 500 });
}

export async function GET() {
  try {
    return Response.json(await readQueueModes());
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(req: Request) {
  if (!isApiRequestAllowed(req)) {
    return Response.json({ error: "Untrusted API request" }, { status: 403 });
  }
  if (!hasJsonContentType(req)) {
    return Response.json({ error: "Content-Type must be application/json" }, { status: 415 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const result = parseQueueModeUpdate(body);
  if ("error" in result) return Response.json(result, { status: 400 });
  try {
    await writeQueueModes(result.update);
    // The TUI applies its choice to the running session at once; here every open one.
    await applyQueueModesToLiveSessions();
    return Response.json(await readQueueModes());
  } catch (error) {
    return errorResponse(error);
  }
}

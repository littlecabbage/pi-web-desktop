import { parseQueueModeUpdate } from "@pi-web-desktop/core/config/queue-modes";
import { NextResponse } from "next/server";
import { readQueueModes, writeQueueModes } from "@pi-web-desktop/pi-runtime/tools/queue-settings";
import { hasJsonContentType, isApiRequestAllowed } from "@/lib/request-security";
import { errorMessage } from "@/lib/errors";
import { applyQueueModesToLiveSessions } from "@/lib/rpc-manager";

export const dynamic = "force-dynamic";

function errorResponse(error: unknown) {
  return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
}

export async function GET() {
  try {
    return NextResponse.json(await readQueueModes());
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(req: Request) {
  if (!isApiRequestAllowed(req)) {
    return NextResponse.json({ error: "Untrusted API request" }, { status: 403 });
  }
  if (!hasJsonContentType(req)) {
    return NextResponse.json({ error: "Content-Type must be application/json" }, { status: 415 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const result = parseQueueModeUpdate(body);
  if ("error" in result) return NextResponse.json(result, { status: 400 });
  try {
    await writeQueueModes(result.update);
    // The TUI applies its choice to the running session at once; here every open one.
    await applyQueueModesToLiveSessions();
    return NextResponse.json(await readQueueModes());
  } catch (error) {
    return errorResponse(error);
  }
}

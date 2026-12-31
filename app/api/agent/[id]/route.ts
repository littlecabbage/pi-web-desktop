import { NextResponse } from "next/server";
import { agentSessions } from "@/lib/agent-sessions";
import { cwdMissingBody, missingCwdFromBody } from "@/lib/missing-cwd";
import { EXTENSION_REPORTED_CODE } from "@pi-web-desktop/contracts/agent";
import { errorMessage, httpErrorStatus, refusal } from "@/lib/errors";

// POST /api/agent/[id] - Send a command to an existing session
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  let commandType: string | undefined;
  let promptAccepted = false;

  try {
    const body = await req.json().catch(() => {
      throw refusal("Request body must be JSON", 400);
    }) as { type: string; [key: string]: unknown };
    commandType = typeof body.type === "string" ? body.type : undefined;
    const requestedToolNames = body.toolNames;
    if (
      requestedToolNames !== undefined
      && (!Array.isArray(requestedToolNames) || requestedToolNames.some((name) => typeof name !== "string"))
    ) {
      throw refusal("toolNames must be an array of strings", 400);
    }
    const toolNames = requestedToolNames as string[] | undefined;

    const result = await agentSessions.submit(id, body, toolNames);
    if (!result) {
      return NextResponse.json({
        error: "Session not found",
        ...(body.type === "prompt"
          ? { code: "prompt_rejected", accepted: false }
          : {}),
      }, { status: 404 });
    }

    promptAccepted = body.type === "prompt";
    return NextResponse.json({ success: true, data: result.data });
  } catch (error) {
    // Read by its fields: the wrapper that threw may come from another route's bundle.
    const missingCwd = missingCwdFromBody(error);
    return NextResponse.json({
      error: errorMessage(error),
      ...(missingCwd ? cwdMissingBody(missingCwd) : {}),
      ...((error as { code?: unknown } | null)?.code === EXTENSION_REPORTED_CODE ? { code: EXTENSION_REPORTED_CODE } : {}),
      ...(commandType === "prompt" && !promptAccepted
        ? { code: "prompt_rejected", accepted: false }
        : {}),
    }, { status: httpErrorStatus(error) });
  }
}

// GET /api/agent/[id] - Get current agent state
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  try {
    const state = await agentSessions.state(id);
    if (!state) return NextResponse.json({ running: false });
    // Status reads leave out the system prompt, most of the reply (agentStatusUrl()).
    if (new URL(req.url).searchParams.get("systemPrompt") === "0") delete state.systemPrompt;
    return NextResponse.json({ running: true, state });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: httpErrorStatus(error) });
  }
}

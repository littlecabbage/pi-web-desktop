import { abortSubagent, getSubagentRun, steerSubagent } from "../../services/agent/rpc-manager.ts";
import { errorMessage, httpErrorStatus } from "@pi-web-desktop/contracts/errors";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const run = await getSubagentRun(id);
    if (!run) return Response.json({ error: "Subagent not found" }, { status: 404 });
    return Response.json({ run });
  } catch (error) {
    return Response.json({ error: errorMessage(error) }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const body = await req.json() as { action?: unknown; message?: unknown };
    if (body.action === "steer") {
      if (typeof body.message !== "string" || !body.message.trim()) {
        return Response.json({ error: "message required" }, { status: 400 });
      }
      await steerSubagent(id, body.message);
    } else if (body.action === "abort") {
      await abortSubagent(id);
    } else {
      return Response.json({ error: "action must be steer or abort" }, { status: 400 });
    }
    return Response.json({ ok: true, run: await getSubagentRun(id) });
  } catch (error) {
    return Response.json({ error: errorMessage(error) }, { status: httpErrorStatus(error) });
  }
}

import { startServerPerf } from "../../services/perf.ts";
import { renameSession, sessionDetail } from "../../services/sessions/session-queries.ts";
import { deleteSessions } from "../../services/sessions/session-delete.ts";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const perf = startServerPerf("GET /api/sessions/[id]");
  try {
    perf?.span("resolve");
    const searchParams = new URL(req.url).searchParams;
    const rawTail = Number(searchParams.get("tail"));
    const detail = await sessionDetail(id, {
      force: searchParams.get("force") === "1",
      summaryTree: searchParams.get("tree") === "summary",
      deferThinking: searchParams.has("deferThinking"),
      deferToolResultImages: searchParams.has("deferMedia"),
      deferUploads: searchParams.get("deferUploads") === "1",
      tail: Number.isFinite(rawTail) && rawTail > 0 ? Math.min(rawTail, 1000) : 50,
    }, perf);
    if (!detail) return Response.json({ error: "Session not found" }, { status: 404 });
    const response = Response.json(detail);
    return perf?.attach(response) ?? response;
  } catch (error) {
    return Response.json({ error: String(error) }, { status: 500 });
  }
}

// PATCH /api/sessions/[id]  body: { name: string }
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const { name } = await req.json() as { name?: string };
    if (typeof name !== "string") {
      return Response.json({ error: "name is required" }, { status: 400 });
    }
    const renamed = await renameSession(id, name.trim());
    if (!renamed) {
      return Response.json({ error: "Session not found" }, { status: 404 });
    }
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: String(error) }, { status: 500 });
  }
}

// DELETE /api/sessions/[id] - the session and the subagent sessions below it (apps/server/src/services/sessions/session-delete.ts).
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const { missing } = await deleteSessions([id]);
    if (missing.length > 0) {
      return Response.json({ error: "Session not found" }, { status: 404 });
    }
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: String(error) }, { status: 500 });
  }
}

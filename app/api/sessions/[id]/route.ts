import { NextResponse } from "next/server";
import { startServerPerf } from "@/lib/perf";
import { renameSession, sessionDetail } from "@/lib/session-queries";
import { deleteSessions } from "@/lib/session-delete";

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
    if (!detail) return NextResponse.json({ error: "Session not found" }, { status: 404 });
    const response = NextResponse.json(detail);
    return perf?.attach(response) ?? response;
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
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
      return NextResponse.json({ error: "name is required" }, { status: 400 });
    }
    const renamed = await renameSession(id, name.trim());
    if (!renamed) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

// DELETE /api/sessions/[id] - the session and the subagent sessions below it (lib/session-delete.ts).
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const { missing } = await deleteSessions([id]);
    if (missing.length > 0) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

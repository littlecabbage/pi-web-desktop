import { NextResponse } from "next/server";
import { sessionPage } from "@/lib/session-queries";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const url = new URL(req.url);
  const leafId = url.searchParams.get("leafId") ?? undefined;
  const deferThinking = url.searchParams.has("deferThinking");
  const deferToolResultImages = url.searchParams.has("deferMedia");
  // `tail` caps the ancestor chain returned (default 50); `before` rewinds the
  // walk start to an older entry so the client can page upward without
  // re-fetching the whole active branch.
  const rawTail = Number(url.searchParams.get("tail"));
  const tail = Number.isFinite(rawTail) && rawTail > 0 ? Math.min(rawTail, 1000) : 50;
  const before = url.searchParams.get("before") ?? undefined;
  // `through` (a search hit) extends the page down to that entry, however far.
  const through = url.searchParams.get("through") ?? undefined;

  try {
    const page = await sessionPage(id, {
      leafId, before, through, tail, deferThinking, deferToolResultImages,
      deferUploads: url.searchParams.get("deferUploads") === "1",
    });
    if (!page) return NextResponse.json({ error: "Session not found" }, { status: 404 });
    return NextResponse.json(page);
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

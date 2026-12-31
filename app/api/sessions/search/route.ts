import { NextResponse } from "next/server";
import { sessionCatalog } from "@/lib/session-reader";
import { MAX_QUERY_LENGTH } from "@pi-web-desktop/core/sessions/search";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const query = (new URL(request.url).searchParams.get("q") ?? "").trim();
  const headers = { "Cache-Control": "no-store" };
  if (query.length > MAX_QUERY_LENGTH) {
    return NextResponse.json({ error: `Search query exceeds ${MAX_QUERY_LENGTH} characters` }, { status: 400, headers });
  }
  try {
    return NextResponse.json(await sessionCatalog.search(query, request.signal), { headers });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500, headers });
  }
}

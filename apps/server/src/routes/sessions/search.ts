import { sessionCatalog } from "@pi-web-desktop/pi-runtime/sessions/session-reader";
import { MAX_QUERY_LENGTH } from "@pi-web-desktop/core/sessions/search";

export async function GET(request: Request) {
  const query = (new URL(request.url).searchParams.get("q") ?? "").trim();
  const headers = { "Cache-Control": "no-store" };
  if (query.length > MAX_QUERY_LENGTH) {
    return Response.json({ error: `Search query exceeds ${MAX_QUERY_LENGTH} characters` }, { status: 400, headers });
  }
  try {
    return Response.json(await sessionCatalog.search(query, request.signal), { headers });
  } catch (error) {
    return Response.json({ error: String(error) }, { status: 500, headers });
  }
}

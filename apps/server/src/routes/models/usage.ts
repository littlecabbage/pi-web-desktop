import { hasJsonContentType, isApiRequestAllowed } from "../../security/request-security.ts";
import { isProviderUsageId, queryProviderUsage } from "@pi-web-desktop/pi-runtime/models/provider-usage";

export async function POST(request: Request) {
  if (!isApiRequestAllowed(request)) return Response.json({ error: "Untrusted API request" }, { status: 403 });
  if (!hasJsonContentType(request)) return Response.json({ error: "Content-Type must be application/json" }, { status: 415 });

  let body: { providerId?: unknown };
  try {
    body = await request.json() as { providerId?: unknown };
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const providerId = typeof body.providerId === "string" ? body.providerId : "";
  if (!isProviderUsageId(providerId)) return Response.json({ error: "Unsupported provider" }, { status: 400 });

  try {
    const result = await queryProviderUsage(providerId);
    return Response.json(result);
  } catch {
    return Response.json({
      providerId,
      status: "query-failed",
      message: "The provider usage query failed.",
    });
  }
}

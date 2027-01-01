import { ComponentError, type createComponentHost } from "@pi-web-desktop/core/component-host/host";
import { hasJsonContentType, isApiRequestAllowed } from "../security/request-security.ts";

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function componentRequest(request: Request, getHost: () => ReturnType<typeof createComponentHost>) {
  if (!isApiRequestAllowed(request)) return json({ error: "Untrusted API request" }, 403);
  try {
    if (request.method === "HEAD") {
      const params = new URL(request.url).searchParams;
      getHost().authorize({
        id: params.get("id"), protocol: Number(params.get("protocol")), capability: params.get("capability"),
      }, "tunnel");
      return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
    }
    if (request.method === "GET") return json(getHost().list());
    if (!hasJsonContentType(request)) return json({ error: "Content-Type must be application/json" }, 415);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Invalid JSON body" }, 400);
    }
    if (request.method === "PUT") return json(getHost().update(body));
    if (request.method === "POST") return json({ result: await getHost().call(body, request.signal) });
    return json({ error: "Unsupported component request" }, 405);
  } catch (error) {
    if (error instanceof ComponentError) return json({ error: error.message }, error.status);
    return json({ error: "Component host unavailable" }, 500);
  }
}

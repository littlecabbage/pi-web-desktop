import { isApiRequestAllowed, isApiRequestHostAllowed, isHtmlPreviewRequest } from "./security/request-security.ts";
import { pageFramingHeaders } from "./security/frame-ancestors.ts";
import type { Route } from "./http/routes.ts";

export type Handler = (request: Request) => Response | Promise<Response>;

function routeOrder({ path }: Route) {
  if (path.includes("[...")) return 2;
  return path.includes("[") ? 1 : 0;
}

export function createApp(routes: readonly Route[], page?: Handler): Handler {
  // /api/files/manage must win over /api/files/[...path] regardless of registration order.
  const ordered = [...routes].sort((a, b) => routeOrder(a) - routeOrder(b));
  return async request => {
    const { pathname } = new URL(request.url);
    if (pathname !== "/api" && !pathname.startsWith("/api/")) {
      const response = isApiRequestHostAllowed(request)
        ? await page?.(request) ?? new Response("Not found", { status: 404 })
        : new Response("Untrusted request", { status: 403 });
      for (const [key, value] of pageFramingHeaders()) response.headers.set(key, value);
      return response;
    }

    const allowed = isHtmlPreviewRequest(request)
      ? isApiRequestHostAllowed(request)
      : isApiRequestAllowed(request);
    if (!allowed) return Response.json({ error: "Untrusted API request" }, { status: 403 });

    // Split before decoding: a file route's first segment can contain a UNC root.
    let segments;
    try {
      segments = pathname.slice(1).split("/").map(decodeURIComponent);
    } catch {
      return Response.json({ error: "Malformed request path" }, { status: 400 });
    }
    for (const route of ordered) {
      const response = route.match(request, segments);
      if (response) return response;
    }
    return Response.json({ error: "Unknown API route" }, { status: 404 });
  };
}

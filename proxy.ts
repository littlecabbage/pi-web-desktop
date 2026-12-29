import { NextResponse, type NextRequest } from "next/server";
import {
  isApiRequestAllowed,
  isApiRequestHostAllowed,
  isHtmlPreviewRequest,
} from "@/lib/request-security";
import { pageFramingHeaders } from "@/lib/frame-ancestors";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    // Sandboxed preview reads come from an opaque origin. The route checks
    // their token, and the Host check still guards against DNS rebinding.
    const allowed = isHtmlPreviewRequest(request)
      ? isApiRequestHostAllowed(request)
      : isApiRequestAllowed(request);
    return allowed
      ? NextResponse.next()
      : NextResponse.json({ error: "Untrusted API request" }, { status: 403 });
  }

  const response = isApiRequestHostAllowed(request)
    ? NextResponse.next()
    : new NextResponse("Untrusted request", { status: 403 });
  for (const [key, value] of pageFramingHeaders()) response.headers.set(key, value);
  return response;
}

export const config = { matcher: ["/", "/api/:path*"] };

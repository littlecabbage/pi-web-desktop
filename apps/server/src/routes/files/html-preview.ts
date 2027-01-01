import fs from "fs";
import { streamFile } from "../../http/file-stream-response.ts";
import { getWebAssetMime, HTML_PREVIEW_MAX_BYTES } from "@pi-web-desktop/contracts/file-types";
import { htmlPreviewCharset, htmlPreviewPage, lookupHtmlPreview, resolveHtmlPreviewFile } from "../../http/html-preview.ts";
import { HTML_PREVIEW_SANDBOX } from "@pi-web-desktop/contracts/html-preview-sandbox";

// A previewed page and the files it loads (apps/server/src/http/html-preview.ts). The frame is
// an opaque origin, so these requests arrive cross-site with no cookie and
// `proxy.ts` lets this path through on the token alone.
//
// Every answer is sandboxed by its own policy, so even opened outside the
// viewer's frame (a link, a new tab) a page or SVG never runs in Pi Web's
// origin. No frame-ancestors: a page that frames another of its own pages
// has an opaque ancestor, which no source list matches. The token is the
// secret, so the page's own requests need CORS (modules, fetch) and the page
// sends no Referer, as one opened from disk sends none.
const PREVIEW_HEADERS: Record<string, string> = {
  "Content-Security-Policy": `sandbox ${HTML_PREVIEW_SANDBOX}`,
  "Access-Control-Allow-Origin": "*",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store, no-transform",
};

function notFound(): Response {
  return new Response("Not found", { status: 404, headers: PREVIEW_HEADERS });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string; path: string[] }> },
) {
  const { token, path: segments } = await params;
  const grant = lookupHtmlPreview(token);
  if (!grant) return notFound();
  const filePath = resolveHtmlPreviewFile(grant, segments);
  if (!filePath) return notFound();
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return notFound();
  }
  if (!stat.isFile()) return notFound();

  const contentType = getWebAssetMime(filePath);
  if (contentType === "text/html" && stat.size <= HTML_PREVIEW_MAX_BYTES) {
    // The storage shim goes into every page, as the viewer's frame cannot
    // grant real storage, and so does the element picker with each tag's
    // source lines; the file on disk is never changed.
    const bytes = fs.readFileSync(filePath);
    const body = htmlPreviewPage(bytes);
    const charset = htmlPreviewCharset(bytes);
    return new Response(new Uint8Array(body), {
      headers: {
        ...PREVIEW_HEADERS,
        "Content-Type": charset ? `${contentType}; charset=${charset}` : contentType,
        "Content-Length": String(body.length),
      },
    });
  }
  return streamFile(filePath, stat, contentType, request.headers, false, PREVIEW_HEADERS);
}

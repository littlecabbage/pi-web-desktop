import { openAsBlob, readdirSync } from "node:fs";
import { extname, join } from "node:path";
import { webManifestResponse } from "@/lib/web-manifest";
import type { Handler } from "../create-app.ts";

const types: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
};

// Key the trusted build by URL. A request never supplies a filesystem path.
// In particular, a missing chunk from a previous build cannot become index.html.
function webFiles(root: string) {
  const files = new Map<string, string>();
  function visit(directory: string, prefix: string) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      const file = join(directory, entry.name);
      const key = prefix + encodeURIComponent(entry.name);
      if (entry.isDirectory()) visit(file, key + "/");
      else if (entry.isFile() && (types[extname(entry.name)] || entry.name === "LICENSE")) files.set(key, file);
    }
  }
  visit(root, "/");
  const index = files.get("/index.html");
  if (!index) throw new Error("Missing web build in " + root);
  files.set("/", index);
  return files;
}

function acceptsGzip(header: string | null) {
  return header?.split(",").some(value => {
    const [encoding, quality] = value.trim().toLowerCase().split(/\s*;\s*q\s*=\s*/);
    return encoding === "gzip" && (quality === undefined || Number(quality) > 0);
  });
}

export function webPages(root?: string): Handler {
  const files = root ? webFiles(root) : new Map<string, string>();
  return async request => {
    const { pathname } = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    if (pathname === "/manifest.webmanifest") {
      const manifest = webManifestResponse();
      manifest.headers.set("Cache-Control", "no-store");
      return manifest;
    }
    const file = files.get(pathname);
    if (!file) return new Response("Not found", { status: 404 });
    const blob = await openAsBlob(file);
    const type = types[extname(file)] ?? "text/plain; charset=utf-8";
    const headers = new Headers({
      "Content-Type": type,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
    });
    const compressible = blob.size > 1024 && (type.startsWith("text/") || type === types[".svg"]);
    if (compressible) headers.set("Vary", "Accept-Encoding");
    const gzip = compressible && acceptsGzip(request.headers.get("accept-encoding"));
    if (gzip) headers.set("Content-Encoding", "gzip");
    else headers.set("Content-Length", String(blob.size));
    if (request.method === "HEAD") return new Response(null, { headers });
    const body = gzip ? blob.stream().pipeThrough(new CompressionStream("gzip")) : blob;
    return new Response(body, { headers });
  };
}

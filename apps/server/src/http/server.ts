import { createServer, type IncomingMessage, type RequestListener, type ServerResponse } from "node:http";
import { Readable } from "node:stream";
import type { ReadableStream as NodeStream } from "node:stream/web";
import { pipeline } from "node:stream/promises";
import { isApiRequestAllowed } from "../security/request-security.ts";
import { pageFramingHeaders } from "../security/frame-ancestors.ts";
import { peerAddresses } from "./peer.ts";
import type { Handler } from "../create-app.ts";

function toRequest(input: IncomingMessage, signal: AbortSignal): Request | undefined {
  const { method, url, headersDistinct } = input;
  if (!url?.startsWith("/") || url.startsWith("//") || url.startsWith("/\\") ||
      headersDistinct.host?.length !== 1 || (headersDistinct.origin?.length ?? 0) > 1) return;
  const headers = new Headers();
  for (const [name, values] of Object.entries(headersDistinct)) {
    for (const value of values ?? []) headers.append(name, value);
  }
  const init: RequestInit & { duplex: "half" } = { method, headers, signal, duplex: "half" };
  if (method !== "GET" && method !== "HEAD") {
    init.body = Readable.toWeb(input, {
      strategy: { highWaterMark: input.readableHighWaterMark, size: chunk => chunk.byteLength },
    }) as ReadableStream<Uint8Array>;
  }
  const request = new Request("http://" + headersDistinct.host[0] + url, init);
  peerAddresses.set(request, input.socket.remoteAddress ?? "");
  return request;
}

async function send(response: Response, output: ServerResponse, signal: AbortSignal) {
  if (signal.aborted) {
    await response.body?.cancel();
    return;
  }
  output.statusCode = response.status;
  for (const [name, value] of response.headers) {
    if (name !== "set-cookie" && name !== "transfer-encoding") output.setHeader(name, value);
  }
  const cookies = response.headers.getSetCookie();
  if (cookies.length) output.setHeader("set-cookie", cookies);
  if (!response.body || output.req.method === "HEAD") {
    output.end();
    await response.body?.cancel();
    return;
  }
  // Do not buffer or continue pulling a Web stream when the socket stalls.
  const source = Readable.fromWeb(response.body as NodeStream<Uint8Array>, { signal });
  await pipeline(source, output, { signal });
}

export function createHttpServer(handler: Handler, developmentPages?: RequestListener) {
  const server = createServer(async (input, output) => {
    const controller = new AbortController();
    // A complete GET has already ended by the time a Git child or an SSE stream starts.
    // Watch the outgoing side to distinguish that from the client going away.
    output.once("close", () => {
      if (!output.writableFinished) controller.abort();
    });
    let request;
    try {
      request = toRequest(input, controller.signal);
    } catch {
      // A malformed target or unsupported method cannot become a Fetch Request.
    }
    try {
      if (request && developmentPages) {
        const { pathname } = new URL(request.url);
        if (pathname !== "/api" && !pathname.startsWith("/api/") && pathname !== "/manifest.webmanifest") {
          for (const [key, value] of pageFramingHeaders()) output.setHeader(key, value);
          if (!isApiRequestAllowed(request)) output.writeHead(403).end("Untrusted request");
          else if (request.method !== "GET" && request.method !== "HEAD") output.writeHead(405, { Allow: "GET, HEAD" }).end();
          else developmentPages(input, output);
          return;
        }
      }
      const result = request
        ? await handler(request)
        : Response.json({ error: "Bad request" }, { status: 400 });
      await send(result, output, controller.signal);
    } catch {
      if (output.destroyed) return;
      if (output.headersSent) output.destroy();
      else output.writeHead(500, { "Content-Type": "application/json" }).end('{"error":"Internal server error"}');
    } finally {
      if (!input.complete) input.resume();
    }
  });
  // Upgrades do not pass through the HTTP middleware. Check the same host
  // and origin before the development server handles a hot reload socket.
  if (developmentPages) server.on("upgrade", (input, socket) => {
    try {
      const request = toRequest(input, new AbortController().signal);
      if (request && isApiRequestAllowed(request)) return;
    } catch { /* malformed request */ }
    socket.destroy();
  });
  return server;
}

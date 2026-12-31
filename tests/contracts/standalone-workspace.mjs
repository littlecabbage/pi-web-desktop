import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, request } from "node:http";
import { join, resolve } from "node:path";
import { withService } from "./standalone-server.mjs";

// Temporary test origin while the web entry point is still served by Next.
// Route every session, agent and terminal operation, including the browser's
// EventSources, to one service. Preserve Host, Origin and streaming in both directions.
export async function withWorkspaceRoutes(web, env, run, log) {
  if (!process.env.E2E_SERVICE_DIR) return run(web);
  const dir = resolve(process.env.E2E_SERVICE_DIR);
  return withService(join(dir, "server.mjs"), dir, env, async (address, pid) => {
    const api = new URL(address);
    const client = new URL(web);
    let streams = 0;
    const server = createServer((incoming, outgoing) => {
      if (!incoming.url.startsWith("/") || incoming.url.startsWith("//") || incoming.headers.host !== origin.host) {
        outgoing.writeHead(400).end();
        return;
      }
      const target = /^\/api\/(agent|sessions|terminal)(\/|\?|$)/.test(incoming.url) ? api : client;
      const upstream = request({
        hostname: target.hostname, port: target.port, path: incoming.url, method: incoming.method, headers: incoming.headers,
      }, reply => {
        if (target === api && reply.headers["content-type"]?.startsWith("text/event-stream")) streams++;
        outgoing.writeHead(reply.statusCode, reply.headers);
        reply.on("error", () => outgoing.destroy());
        reply.pipe(outgoing);
      });
      upstream.on("error", () => outgoing.destroy());
      outgoing.on("close", () => upstream.destroy());
      incoming.pipe(upstream);
    }).listen(0, "127.0.0.1");
    await once(server, "listening");
    const origin = new URL("http://127.0.0.1:" + server.address().port);
    try {
      await run(origin.origin);
      assert.ok(streams > 0, "No SSE reached the standalone service");
      console.log("PASS standalone HTTP service", { pid, streams });
    } finally {
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    }
  }, log);
}

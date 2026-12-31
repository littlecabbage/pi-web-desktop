import assert from "node:assert/strict";
import { once } from "node:events";
import { get, request } from "node:http";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { createApp } = await jiti.import("../../apps/server/src/create-app.ts");
const { route } = await jiti.import("../../apps/server/src/http/routes.ts");
const { createHttpServer } = await jiti.import("../../apps/server/src/http/server.ts");

async function serve(t, ...routes) {
  const server = createHttpServer(createApp(routes, () => new Response("page")));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  });
  return "http://127.0.0.1:" + server.address().port;
}

// The Fetch client may substitute its own Host. Send the supplied authority on the wire.
async function send(base, path, headers, method = "GET") {
  const req = request(base + path, { method, headers });
  req.end();
  const [response] = await once(req, "response");
  response.resume();
  await once(response, "end");
  return response;
}

test("authority, proxy origins and framing share the current request policy", async t => {
  const env = { ...process.env, PI_WEB_DESKTOP_ALLOWED_HOSTS: "pi.example", PI_WEB_DESKTOP_FRAME_ANCESTORS: "" };
  const previous = process.env;
  process.env = env;
  t.after(() => { process.env = previous; });
  const base = await serve(t, route("/api/test", { GET: () => Response.json(true) }));
  const host = "localhost:30141";
  const browser = { host, origin: "http://" + host, "sec-fetch-site": "same-origin" };
  for (const [status, headers] of [
    [200, { host }], [200, browser], [200, { host: "[::1]:30141" }],
    [200, { host: "192.168.0.2", origin: "http://192.168.0.2" }],
    [200, { ...browser, host: "pi.example", origin: "https://pi.example", "x-forwarded-proto": "https" }],
    [403, { ...browser, host: "untrusted.example" }], [403, { host: "untrusted.example" }],
    [403, { ...browser, origin: "http://localhost:30142" }], [403, { ...browser, origin: "null" }],
    [403, { host, "sec-fetch-site": "same-site" }], [403, { host, "sec-fetch-site": "cross-site" }],
    [403, { host, origin: "https://" + host, "x-forwarded-proto": "https" }],
  ]) {
    const reply = await send(base, "/api/test", headers);
    assert.equal(reply.statusCode, status, JSON.stringify(headers));
    assert.equal(reply.headers["content-security-policy"], undefined);
  }
  const denied = await send(base, "/", { host: "untrusted.example" });
  assert.equal(denied.statusCode, 403);
  assert.equal(denied.headers["x-frame-options"], "SAMEORIGIN");
  assert.equal(denied.headers["content-security-policy"], "frame-ancestors 'self'");
  env.PI_WEB_DESKTOP_FRAME_ANCESTORS = "https://portal.example";
  const allowed = await send(base, "/", { host });
  assert.equal(allowed.statusCode, 200);
  assert.equal(allowed.headers["content-security-policy"], "frame-ancestors 'self' https://portal.example");
  assert.equal(allowed.headers["x-frame-options"], undefined);
});

test("only preview GET/HEAD skip Origin, and document exceptions require a real user navigation", async t => {
  const read = { GET: () => Response.json(true) };
  const base = await serve(t,
    route("/api/html-preview/[token]/[...path]", read),
    route("/api/files/[...path]", read),
    route("/api/sessions/[id]/export", read));
  const opaque = { host: "localhost", "sec-fetch-site": "cross-site", origin: "null" };
  const navigate = { ...opaque, "sec-fetch-mode": "navigate", "sec-fetch-dest": "document", "sec-fetch-user": "?1" };
  const preview = "/api/html-preview/token/doc.html";
  assert.equal((await send(base, preview, opaque)).statusCode, 200);
  assert.equal((await send(base, preview, opaque, "HEAD")).statusCode, 200);
  assert.equal((await send(base, preview, opaque, "POST")).statusCode, 403);
  assert.equal((await send(base, preview, { ...opaque, host: "untrusted.example" })).statusCode, 403);
  assert.equal((await send(base, "/api/files/doc.pdf?type=read", opaque)).statusCode, 403);
  assert.equal((await send(base, "/api/files/doc.pdf?type=read", navigate)).statusCode, 200);
  assert.equal((await send(base, "/api/files/doc.pdf?type=watch", navigate)).statusCode, 403);
  assert.equal((await send(base, "/api/sessions/demo/export", navigate)).statusCode, 200);
});

test("route dispatch preserves encoded file segments, request bodies and separate cookies", async t => {
  const base = await serve(t, route("/api/files/[...path]", {
    async POST(request, { params }) {
      const response = Response.json({ ...await params, input: await request.json() });
      response.headers.append("Set-Cookie", "first=1");
      response.headers.append("Set-Cookie", "second=2");
      return response;
    },
  }, ["POST"]));
  const target = base + "/api/files/%2F%2Fserver%2Fshare/a%20b";
  const bad = await fetch(target, { method: "POST", body: "{}" });
  assert.equal(bad.status, 415);
  const reply = await fetch(target, {
    method: "POST", body: JSON.stringify("字".repeat(100000)),
    headers: { "Content-Type": "application/example+json; charset=utf-8" },
  });
  assert.equal(reply.status, 200);
  assert.deepEqual(reply.headers.getSetCookie(), ["first=1", "second=2"]);
  assert.deepEqual(await reply.json(), { path: ["//server/share", "a b"], input: "字".repeat(100000) });
  assert.equal((await fetch(target)).status, 405);
  assert.equal((await fetch(target, { method: "OPTIONS" })).headers.get("allow"), "OPTIONS, POST");
  assert.equal((await fetch(base + "/api/files/%ff")).status, 400);
  for (const method of ["GET", "POST"]) {
    const missing = await fetch(base + "/api/not-found", { method });
    assert.equal(missing.status, 404);
    assert.ok((await missing.json()).error);
  }
});

test("a catch-all never swallows specific routes or their denied methods", async t => {
  const base = await serve(t,
    route("/api/files/[...path]", { GET: () => Response.json("file") }),
    route("/api/files/[id]", { GET: async (_, { params }) => Response.json((await params).id) }),
    route("/api/files/manage", { POST: () => Response.json("managed") }));
  assert.equal((await fetch(base + "/api/files/manage")).status, 405);
  assert.equal(await (await fetch(base + "/api/files/manage", { method: "POST" })).json(), "managed");
  assert.equal(await (await fetch(base + "/api/files/a")).json(), "a");
  assert.equal(await (await fetch(base + "/api/files/folder/a")).json(), "file");
});

test("the handler receives binary uploads and multipart fields as unparsed Fetch bodies", async t => {
  const base = await serve(t, route("/api/upload", {
    async POST(request) {
      const form = await request.formData();
      const file = form.get("attachment");
      return Response.json({ name: file.name, size: file.size, path: form.get("path") });
    },
    async PUT(request) {
      return new Response(await request.arrayBuffer());
    },
  }));
  const data = new Uint8Array(2 * 1024 * 1024);
  data[42] = 0xff;
  const binary = await fetch(base + "/api/upload", { method: "PUT", body: data });
  assert.deepEqual(new Uint8Array(await binary.arrayBuffer()), data);
  const form = new FormData();
  form.set("path", "docs");
  form.set("attachment", new Blob([data]), "note.bin");
  const reply = await fetch(base + "/api/upload", { method: "POST", body: form });
  assert.deepEqual(await reply.json(), { name: "note.bin", size: data.length, path: "docs" });
});

test("a stalled socket applies backpressure and disconnect releases the live producer", { timeout: 8000 }, async t => {
  const cancelled = Promise.withResolvers();
  const aborted = Promise.withResolvers();
  let pulls = 0;
  const base = await serve(t, route("/api/test-stream", {
    GET(request) {
      request.signal.addEventListener("abort", aborted.resolve, { once: true });
      return new Response(new ReadableStream({
        pull(controller) {
          pulls++;
          if (pulls >= 512) return controller.close();
          controller.enqueue(new Uint8Array(64 * 1024));
        },
        cancel() { cancelled.resolve(); },
      }));
    },
  }));
  const [response] = await once(get(base + "/api/test-stream"), "response");
  response.pause();
  await delay(100);
  assert.ok(pulls > 0 && pulls < 512, "the full 32 MiB producer drained into a paused client");
  response.destroy();
  await Promise.all([aborted.promise, cancelled.promise]);
  const atClose = pulls;
  await delay(50);
  assert.equal(pulls, atClose);
});

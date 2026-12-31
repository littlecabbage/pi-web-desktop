import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createJiti } from "jiti";
import baseline from "../fixtures/p0-inventory.json" with { type: "json" };

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { createApp } = await jiti.import("../../apps/server/src/create-app.ts");
const { webPages } = await jiti.import("../../apps/server/src/http/web-pages.ts");

test("the running API table covers every original path and explicit method exactly once", async () => {
  const { apiRoutes } = await jiti.import("../../apps/server/src/routes/index.ts");
  const actual = Object.fromEntries(apiRoutes.map(({ path, methods }) => [path, methods.join(" ")]));
  assert.equal(apiRoutes.length, Object.keys(actual).length);
  assert.deepEqual(actual, { ...baseline.api, "/api/components": "GET HEAD POST PUT" });
});

test("same-origin Web delivery keeps documents fresh, hashes immutable and unknown API routes separate", async t => {
  const dir = mkdtempSync(join(tmpdir(), "web-delivery-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.throws(() => webPages(dir), /Missing web build/);
  mkdirSync(join(dir, "assets"));
  const js = "export const hash = 'abc';\n".repeat(100);
  for (const [file, content] of Object.entries({
    "index.html": "page", "offline.html": "offline", "sw.js": "worker",
    "assets/main-AcD52670.js": js, ".env": "private", "secret.ts": "private",
  })) writeFileSync(join(dir, file), content);
  const app = createApp([], webPages(dir));
  const get = (path, init) => app(new Request("http://127.0.0.1:30141" + path, {
    ...init, headers: { host: "127.0.0.1:30141", ...init?.headers },
  }));
  const page = await get("/?session=demo");
  assert.equal(await page.text(), "page");
  assert.match(page.headers.get("content-security-policy"), /frame-ancestors/);
  assert.equal(page.headers.get("cache-control"), "no-cache");
  assert.equal(await (await get("/offline.html")).text(), "offline");
  assert.equal((await get("/sw.js?v=2")).headers.get("cache-control"), "no-cache");
  assert.equal((await get("/api/unknown")).headers.get("content-type"), "application/json");
  for (const path of ["/assets/missing.js", "/.env", "/secret.ts", "/assets/..%2fsecret.ts", "/api/unknown", "/missing"]) {
    assert.equal((await get(path)).status, 404, path);
  }
  const path = "/assets/main-AcD52670.js";
  const encoded = await get(path, { headers: { "accept-encoding": "br, gzip" } });
  assert.equal(encoded.headers.get("content-encoding"), "gzip");
  assert.match(encoded.headers.get("cache-control"), /immutable/);
  assert.equal(await new Response(encoded.body.pipeThrough(new DecompressionStream("gzip"))).text(), js);
  const head = await get(path, { method: "HEAD", headers: { "accept-encoding": "gzip;q=0" } });
  assert.equal(head.body, null);
  assert.equal(Number(head.headers.get("content-length")), js.length);
  assert.equal((await get("/", { method: "POST" })).status, 405);
  const name = process.env.PI_WEB_DESKTOP_APP_NAME;
  try {
    process.env.PI_WEB_DESKTOP_APP_NAME = "Work";
    const manifest = await get("/manifest.webmanifest");
    assert.equal(manifest.headers.get("cache-control"), "no-store");
    assert.deepEqual(await manifest.json(), { ...baseline.manifest.body, name: "Work", short_name: "Work" });
  } finally {
    if (name === undefined) delete process.env.PI_WEB_DESKTOP_APP_NAME;
    else process.env.PI_WEB_DESKTOP_APP_NAME = name;
  }
});

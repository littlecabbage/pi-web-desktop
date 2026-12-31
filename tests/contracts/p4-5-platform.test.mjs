import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { createApp } = await jiti.import("../../apps/server/src/create-app.ts");
const { platformRoutes } = await jiti.import("../../apps/server/src/routes/platform.ts");
const { api } = JSON.parse(readFileSync(new URL("../fixtures/p0-inventory.json", import.meta.url), "utf8"));
const call = (app, path, method) => app(new Request("http://localhost" + path, { method, headers: { host: "localhost" } }));

test("all platform methods agree with the original service, with HEAD and OPTIONS added by the transport", async () => {
  const routes = platformRoutes();
  const app = createApp(routes);
  assert.equal(new Set(routes.map(entry => entry.path)).size, 38);
  let total = 0;
  for (const entry of routes) {
    const methods = api[entry.path].split(" ");
    total += methods.length;
    if (methods.includes("GET")) methods.push("HEAD");
    const path = entry.path.replace(/\[\w+\]/g, "sample");
    const result = await call(app, path, "OPTIONS");
    assert.equal(result.status, 204, entry.path);
    assert.equal(result.headers.get("allow"), [...methods, "OPTIONS"].sort().join(", "), entry.path);
  }
  assert.equal(total, 58);
});

test("component routes use the supplied host including its own HEAD check, separate from pi extensions", async () => {
  const standalone = createApp(platformRoutes());
  assert.equal((await call(standalone, "/api/components", "GET")).status, 404);
  assert.equal((await call(standalone, "/api/prompt-optimization", "POST")).status, 404);
  const callLog = [];
  const handle = request => {
    callLog.push(request.method);
    return new Response(null, { status: 204 });
  };
  const app = createApp(platformRoutes({
    components: { GET: handle, PUT: handle, POST: handle, HEAD: () => new Response(null, { status: 403 }) },
    optimize: handle,
  }));
  for (const method of ["GET", "PUT", "POST"]) assert.equal((await call(app, "/api/components", method)).status, 204);
  assert.equal((await call(app, "/api/components", "HEAD")).status, 403);
  assert.equal((await call(app, "/api/prompt-optimization", "POST")).status, 204);
  assert.equal((await call(app, "/api/prompt-optimization", "GET")).status, 405);
  assert.equal((await call(app, "/api/plugins", "OPTIONS")).status, 204);
  assert.deepEqual(callLog, ["GET", "PUT", "POST", "POST"]);
});

import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../../../", import.meta.url)) },
  fsCache: false,
});
const { GET, POST, PUT } = await jiti.import("./route.ts");
const { componentRequest } = await jiti.import("@/lib/component-host/http.ts");
const { createServerHost } = await jiti.import("@/lib/component-host/server.ts");

const target = { id: "example", protocol: 1 };
const entry = {
  ...target, capabilities: ["panel", "call"],
  load: async () => ({ call: input => ({ echo: input }) }),
};

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), "component-api-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function request(method, body, headers) {
  return new Request("http://localhost:30141/api/components", {
    method, body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { host: "localhost:30141", origin: "http://localhost:30141", "content-type": "application/json", ...headers },
  });
}

test("Next checks origin and JSON before touching a component", async () => {
  for (const [method, handler] of Object.entries({ GET, PUT, POST })) {
    assert.equal((await handler(request(method, undefined, { origin: "https://other.invalid" }))).status, 403);
  }
  assert.equal((await PUT(request("PUT", {}, { "content-type": "text/plain" }))).status, 415);
  assert.equal((await POST(request("POST", "{"))).status, 400);
});

test("the same endpoint lists, controls and calls trusted entries, independent of pi settings", async t => {
  const dir = workspace(t);
  writeFileSync(join(dir, "settings.json"), "{}");
  const host = createServerHost([entry], dir);
  const send = (method, body) => componentRequest(request(method, body), () => host);
  const response = await send("GET");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    components: [{ ...target, enabled: true, capabilities: ["panel", "call"] }],
  });
  const call = { ...target, capability: "call", input: "test" };
  assert.equal((await send("POST", { ...call, protocol: 2 })).status, 409);
  assert.equal((await send("POST", { ...call, id: "unknown" })).status, 404);
  assert.deepEqual(await (await send("POST", call)).json(), { result: { echo: "test" } });
  assert.equal((await (await send("PUT", { ...target, enabled: false })).json()).components[0].enabled, false);
  assert.equal((await send("POST", call)).status, 403);
  assert.equal(createServerHost([entry], dir).list().components[0].enabled, false);
  assert.equal(readFileSync(join(dir, "settings.json"), "utf8"), "{}");
  assert.deepEqual(readdirSync(dir).sort(), ["pi-web-desktop-components.json", "settings.json"]);
  assert.equal((await send("PUT", { ...target, enabled: true })).status, 200);
  assert.equal(createServerHost([entry], dir).list().components[0].enabled, true);
});

test("bad preferences fail closed without leaking details and never block an empty installation", async t => {
  const dir = workspace(t);
  const path = join(dir, "pi-web-desktop-components.json");
  writeFileSync(path, "invalid preferences");
  const get = entries => componentRequest(request("GET"), () => createServerHost(entries, dir));
  const error = await get([entry]);
  assert.equal(error.status, 500);
  assert.deepEqual(await error.json(), { error: "Component host unavailable" });
  assert.deepEqual(await (await get([])).json(), { components: [] });
  assert.equal(readFileSync(path, "utf8"), "invalid preferences");
});

test("native HEAD authorizes an enabled tunnel capability and no server method", async t => {
  const host = createServerHost([{ ...target, capabilities: ["panel", "tunnel"] }, { ...entry, id: "other" }], workspace(t));
  const check = async (id = target.id, protocol = 1) => {
    const url = "http://127.0.0.1:30142/api/components?id=" + id + "&protocol=" + protocol + "&capability=tunnel";
    return (await componentRequest(new Request(url, { method: "HEAD", headers: { host: "127.0.0.1:30142" } }), () => host)).status;
  };
  assert.equal(await check(), 204);
  assert.equal(await check("other"), 403);
  assert.equal(await check("absent"), 404);
  assert.equal(await check(target.id, 2), 409);
  assert.equal((await componentRequest(request("POST", { ...target, capability: "tunnel" }), () => host)).status, 403);
  host.update({ ...target, enabled: false });
  assert.equal(await check(), 403);
});

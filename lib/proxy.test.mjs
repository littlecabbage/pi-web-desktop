import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { createApp } = await jiti.import("../apps/server/src/create-app.ts");
const { route } = await jiti.import("../apps/server/src/http/routes.ts");
const ok = () => new Response("accepted");
const proxy = createApp([route("/api/[[...rest]]", { GET: ok })], ok);

function request(path, headers = {}) {
  return new Request(`http://localhost${path}`, {
    headers: { Host: "localhost", ...headers },
  });
}

function setEnv(t, entries) {
  for (const [name, value] of Object.entries(entries)) {
    const original = process.env[name];
    t.after(() => {
      if (original === undefined) delete process.env[name];
      else process.env[name] = original;
    });
    process.env[name] = value;
  }
}

test("the app and API open directly even with obsolete password settings and cookies", async (t) => {
  setEnv(t, { PI_WEB_DESKTOP_PASSWORD: "ignored", PI_WEB_PASSWORD: "obsolete" });
  for (const path of ["/?session=abc", "/api", "/api/sessions", "/api/agent/running"]) {
    for (const headers of [{}, { Authorization: "Basic invalid", Cookie: "pi_web_desktop_session=old" }]) {
      const response = await proxy(request(path, headers));
      assert.equal(response.status, 200);
      assert.equal(await response.text(), "accepted");
      for (const name of ["location", "www-authenticate", "set-cookie"]) {
        assert.equal(response.headers.has(name), false);
      }
    }
  }
});

test("an allowed proxy host can serve the page and same-origin API requests", async (t) => {
  setEnv(t, { PI_WEB_DESKTOP_ALLOWED_HOSTS: "desk.example" });
  const headers = { Host: "desk.example:10004", Origin: "http://desk.example:10004" };
  assert.equal((await proxy(request("/", headers))).status, 200);
  assert.equal((await proxy(request("/api/sessions", headers))).status, 200);
  assert.equal((await proxy(request("/api/sessions", { ...headers, Origin: "http://desk.example:9000" }))).status, 403);
});

test("an untrusted host or cross-origin API request is still refused", async (t) => {
  setEnv(t, { PI_WEB_DESKTOP_ALLOWED_HOSTS: "", PI_WEB_DESKTOP_HOSTNAME: "localhost" });
  for (const path of ["/", "/api", "/api/sessions"]) {
    assert.equal((await proxy(request(path, { Host: "outside.example" }))).status, 403);
  }
  for (const headers of [
    { Origin: "https://outside.example" },
    { "Sec-Fetch-Site": "same-site" },
    { "Sec-Fetch-Site": "cross-site" },
  ]) {
    const response = await proxy(request("/api/sessions", headers));
    assert.equal(response.status, 403);
  }
});

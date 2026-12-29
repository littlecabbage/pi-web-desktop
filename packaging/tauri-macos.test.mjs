import assert from "node:assert/strict";
import { once } from "node:events";
import http from "node:http";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import desktop from "../desktop/bootstrap.cjs";

test("the desktop accepts only a fresh matching launch record", () => {
  const start = Date.now();
  const record = {
    pid: process.pid, nextPid: 42, hostname: "127.0.0.1", port: 30142,
    startedAt: new Date(start).toISOString(),
  };
  assert.equal(desktop.matchesLauncher(record, 30142, start), true);
  for (const change of [
    { pid: process.pid + 1 }, { nextPid: -1 }, { nextPid: "42" },
    { hostname: "0.0.0.0" }, { port: 30141 }, { startedAt: new Date(start - 1).toISOString() },
  ]) {
    assert.equal(desktop.matchesLauncher({ ...record, ...change }, 30142, start), false);
  }
});

test("desktop authentication rejects redirects, unsuccessful or missing sessions", async (t) => {
  let calls = 0;
  const server = http.createServer((req, res) => {
    assert.equal(req.method, "POST");
    assert.equal(req.url, "/api/web-auth");
    assert.equal(req.headers.origin, "http://" + req.headers.host);
    const headers = { "Set-Cookie": "pi_web_session=v1.999.aabb.ccdd; Path=/; HttpOnly; SameSite=Lax" };
    if (++calls === 1) res.writeHead(307, { ...headers, Location: "/should-not-follow" });
    else if (calls === 2) res.writeHead(401, headers);
    else if (calls === 3) res.writeHead(200);
    else res.writeHead(200, headers);
    res.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const { port } = server.address();
  for (let i = 0; i < 3; i++) {
    await assert.rejects(desktop.authenticate(port, "example"), /Desktop sign-in failed/);
  }
  assert.equal(await desktop.authenticate(port, "example"), "v1.999.aabb.ccdd");
  assert.equal(calls, 4);
});

test("desktop links preserve internal navigation and explicit downloads", () => {
  const opened = [];
  let click;
  const location = new URL("http://127.0.0.1:30142/");
  vm.runInNewContext(readFileSync(new URL("../desktop/window.js", import.meta.url), "utf8"), {
    location, URL, window: { addEventListener() {}, open: (...args) => opened.push(args) },
    document: { addEventListener(name, handler) { if (name === "click") click = handler; } },
  });
  function follow(href, download = false) {
    const link = { href, target: "_blank", hasAttribute: () => download };
    click({ target: { closest: () => link }, preventDefault() { link.prevented = true; } });
    return link;
  }
  assert.equal(follow("/?session=a").target, "_self");
  assert.equal(follow("https://example.org/data", true).prevented, undefined);
  assert.equal(follow("https://example.org/").prevented, true);
  assert.deepEqual(opened, [["https://example.org/", "_blank", "noopener,noreferrer"]]);
});

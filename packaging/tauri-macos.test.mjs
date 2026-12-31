import assert from "node:assert/strict";
import { once } from "node:events";
import http from "node:http";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import desktop from "../apps/desktop/bootstrap.cjs";

test("the login shell cannot override the private server or its SDK directory", () => {
  const env = { PI_CODING_AGENT_DIR: "/isolated" };
  const shell = {
    PORT: "7777", HOSTNAME: "external", NODE_OPTIONS: "-r bad", PI_DESKTOP_NODE: "external",
    HOME: "/external", PI_CODING_AGENT_DIR: "/external", PATH: "/tools", LANG: "en_US.UTF-8",
  };
  for (const prefix of ["PI_WEB_", "PI_WEB_DESKTOP_"]) {
    for (const key of ["HOSTNAME", "DESKTOP_PORT", "PORT", "APP_PID", "ALLOWED_HOSTS", "NO_OPEN"]) {
      shell[prefix + key] = "external";
    }
  }
  desktop.mergeLoginEnvironment(env, shell);
  assert.deepEqual(env, { PI_CODING_AGENT_DIR: "/isolated", PATH: "/tools", LANG: "en_US.UTF-8" });
});

test("the desktop accepts only a fresh matching launch record", () => {
  const start = Date.now();
  const record = {
    protocol: 1, reused: false, owner: "desktop", url: "http://127.0.0.1:30142",
    pid: process.pid, serverPid: 42, hostname: "127.0.0.1", port: 30142,
    startedAt: new Date(start).toISOString(),
  };
  assert.equal(desktop.matchesLauncher(record, 30142, start), true);
  const shared = { ...record, reused: true, owner: "cli", pid: process.pid + 1 };
  assert.equal(desktop.matchesLauncher(shared, 30143, start + 50), true);
  assert.equal(desktop.matchesLauncher({ ...shared, owner: "unknown" }, 30143, start + 50), false);
  for (const change of [
    { pid: process.pid + 1 }, { serverPid: -1 }, { serverPid: "42" },
    { reused: true }, { protocol: 0 }, { owner: "cli" }, { url: "https://example.org" },
    { hostname: "0.0.0.0" }, { port: 30141 }, { startedAt: new Date(start - 1).toISOString() },
  ]) {
    assert.equal(desktop.matchesLauncher({ ...record, ...change }, 30142, start), false);
  }
});

test("desktop waits for a complete home page without credentials or redirects", async (t) => {
  let calls = 0;
  const server = http.createServer((req, res) => {
    assert.equal(req.method, "GET");
    assert.equal(req.url, "/");
    assert.equal(req.headers.cookie, undefined);
    assert.equal(req.headers.authorization, undefined);
    if (++calls === 1) res.writeHead(307, { Location: "/should-not-follow" });
    else if (calls === 2) res.writeHead(503);
    else if (calls === 3) res.writeHead(200, { "Content-Length": "200" });
    res.end("<html></html>");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const { port } = server.address();
  await assert.rejects(desktop.waitForHome(port), /Desktop home unavailable \(307\)/);
  await assert.rejects(desktop.waitForHome(port), /Desktop home unavailable \(503\)/);
  await assert.rejects(desktop.waitForHome(port));
  await desktop.waitForHome(port);
  assert.equal(calls, 4);
});

test("desktop links preserve internal navigation and explicit downloads", () => {
  const opened = [];
  let click;
  const location = new URL("http://127.0.0.1:30142/");
  vm.runInNewContext(readFileSync(new URL("../apps/desktop/window.js", import.meta.url), "utf8"), {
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

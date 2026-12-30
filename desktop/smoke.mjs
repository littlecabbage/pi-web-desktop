// Launch the actual Tauri executable, not a second implementation of its Node
// command. The shell must copy the read-only runtime and load its own WebView.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const source = process.argv[2] || fileURLToPath(new URL("./out/Pi Web Desktop.app", import.meta.url));
const contents = path.resolve(source, "Contents");
const { getRunDir } = createRequire(import.meta.url)(path.join(contents,
  "Resources/payload/app/node_modules/@littlecabbage/pi-web-desktop/bin/run-records.js"));
const temp = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), "pi-web-desktop-smoke-")));
const cwd = path.join(temp, "project");
const log = path.join(temp, "Library/Logs/io.github.littlecabbage.pi-web-desktop/server.log");
const env = {
  HOME: temp, CFFIXED_USER_HOME: temp, TMPDIR: temp, SHELL: "/bin/sh", PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
  PI_CODING_AGENT_DIR: path.join(temp, "agent"), NEXT_TELEMETRY_DISABLED: "1",
};
const runDir = getRunDir(env);
const records = () => fs.existsSync(runDir) ? fs.readdirSync(runDir).filter((name) => /^\d+\.json$/.test(name)) : [];
let app;

async function start() {
  app = spawn(path.join(contents, "MacOS/Pi Web Desktop"), [], { cwd, stdio: "inherit", env });
  await once(app, "spawn");
  for (let i = 0; i < 600; i++) {
    assert.ok(app.exitCode === null && app.signalCode === null, "Tauri exited before loading its window");
    if (fs.existsSync(log) && fs.readFileSync(log, "utf8").includes("[desktop] Page loaded")) {
      const files = records();
      assert.equal(files.length, 1, "Expected one isolated launcher");
      const record = JSON.parse(fs.readFileSync(path.join(runDir, files[0]), "utf8"));
      assert.equal(record.hostname, "127.0.0.1");
      assert.ok(Number.isInteger(record.port) && record.port > 0 && record.port <= 65535);
      assert.equal(files[0], record.pid + ".json");
      const parent = execFileSync("/bin/ps", ["-p", String(record.pid), "-o", "ppid="], { encoding: "utf8" });
      assert.equal(Number(parent), app.pid, "Launcher does not belong to this app");
      console.log("OK Tauri window and isolated launcher");
      return "http://127.0.0.1:" + record.port;
    }
    await delay(200);
  }
  throw new Error("Timed out waiting for the Tauri window to load");
}

async function check() {
  fs.mkdirSync(cwd);
  fs.writeFileSync(path.join(cwd, "test.txt"), "desktop-test");
  const origin = await start();
  const request = async (url, body, method = body ? "POST" : "GET") => {
    const response = await fetch(origin + url, {
      method, redirect: "manual", signal: AbortSignal.timeout(16000),
      headers: { origin, "content-type": "application/json" },
      body: body && JSON.stringify(body),
    });
    assert.equal(response.status, 200, method + " " + url + " returned " + response.status);
    return response;
  };
  const home = await request("/");
  assert.equal(home.headers.has("set-cookie"), false);
  assert.match(await home.text(), /Pi Web Desktop/);
  const { sessions } = await (await request("/api/sessions?summary=1")).json();
  assert.equal(sessions.length, 0);
  console.log("OK direct home access, empty isolated session list");

  const session = await (await request("/api/agent/new", { cwd, type: "ensure_session" })).json();
  assert.ok(session.success && session.sessionId);
  const events = await request("/api/agent/" + session.sessionId + "/events");
  assert.match(events.headers.get("content-type"), /text\/event-stream/);
  const eventReader = events.body.getReader();
  assert.ok((await eventReader.read()).value.length);
  await eventReader.cancel();
  console.log("OK Pi SDK session and SSE");
  const listing = await request("/api/files" + cwd + "?type=list");
  assert.match(await listing.text(), /test\.txt/);
  const body = await request("/api/files" + cwd + "/test.txt?type=read");
  assert.match(await body.text(), /desktop-test/);
  console.log("OK project listing and file read");

  const { id } = await (await request("/api/terminal", { cwd })).json();
  assert.ok(id);
  try {
    const stream = await request("/api/terminal/events?t=" + id + ":0");
    const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader();
    await request("/api/terminal/" + id, { type: "input", data: "echo $((521*33))\r" });
    let text = "";
    while (!text.includes("17193")) {
      const part = await reader.read();
      assert.ok(!part.done);
      text += part.value;
    }
    await reader.cancel();
    console.log("OK terminal PTY input and streamed output");
  } finally {
    await request("/api/terminal/" + id, null, "DELETE");
  }
}

async function stop() {
  if (app?.pid && app.exitCode === null && app.signalCode === null) {
    const exited = once(app, "exit");
    app.kill("SIGTERM");
    const timeout = setTimeout(() => app.kill("SIGKILL"), 8000);
    await exited.finally(() => clearTimeout(timeout));
  }
  // Even on a hard quit, exit-with-app must reap the launcher and Next server.
  for (let i = 0; i < 100 && records().length; i++) await delay(100);
  assert.deepEqual(records(), [], "Launcher outlived the app");
}

try {
  await check();
} finally {
  await stop().finally(() => fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 }));
}

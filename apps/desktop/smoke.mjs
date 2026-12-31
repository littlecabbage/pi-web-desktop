// Launch the actual Tauri executable, not a second implementation of its Node
// command. The shell must use the read-only runtime and load its own WebView.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const source = process.argv[2] || fileURLToPath(new URL("./out/Pi Web Desktop.app", import.meta.url));
const contents = path.resolve(source, "Contents");
const { getRunDir, isProcessAlive } = createRequire(import.meta.url)(path.join(contents,
  "Resources/payload/app/node_modules/@littlecabbage/pi-web-desktop/bin/run-records.js"));
const bundled = path.join(contents, "Resources/payload/node/bin/node");
const cli = path.join(contents, "Resources/payload/app/node_modules/@littlecabbage/pi-web-desktop/bin/pi-web.js");
const executable = path.join(contents, "MacOS/Pi Web Desktop");
const temp = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), "pi-web-desktop-smoke-")));
const cwd = path.join(temp, "project");
const log = path.join(temp, "Library/Logs/io.github.littlecabbage.pi-web-desktop/server.log");
const env = {
  HOME: temp, CFFIXED_USER_HOME: temp, TMPDIR: temp, SHELL: "/bin/sh", PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
  PI_CODING_AGENT_DIR: path.join(temp, "agent"),
};
const runDir = getRunDir(env);
const records = () => fs.existsSync(runDir) ? fs.readdirSync(runDir).filter((name) => /^\d+\.json$/.test(name)) : [];
let app;
let active;
const readRecord = () => {
  const files = records();
  assert.equal(files.length, 1, "Expected one isolated launcher");
  const record = JSON.parse(fs.readFileSync(path.join(runDir, files[0]), "utf8"));
  assert.equal(files[0], record.pid + ".json");
  return record;
};
const parent = pid => Number(execFileSync("/bin/ps", ["-p", String(pid), "-o", "ppid="], { encoding: "utf8" }));

async function start(existing) {
  const offset = fs.existsSync(log) ? fs.statSync(log).size : 0;
  app = spawn(executable, [], { cwd, stdio: "inherit", env });
  await once(app, "spawn");
  for (let i = 0; i < 600; i++) {
    assert.ok(app.exitCode === null && app.signalCode === null, "Tauri exited before loading its window");
    if (fs.existsSync(log) && fs.readFileSync(log).subarray(offset).toString().includes("[desktop] Page loaded")) {
      const record = readRecord();
      assert.equal(record.hostname, "127.0.0.1");
      assert.ok(Number.isInteger(record.port) && record.port > 0 && record.port <= 65535);
      assert.equal(record.owner, existing ? "cli" : "desktop");
      assert.equal(parent(record.serverPid), record.pid, "Server does not belong to this launcher");
      if (existing) {
        assert.deepEqual(record, existing);
        assert.ok(fs.readFileSync(log, "utf8").includes("Connected to existing service on 127.0.0.1:" + record.port));
      } else {
        assert.equal(parent(record.pid), app.pid, "Launcher does not belong to this app");
        active = record;
      }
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
  const busy = createServer();
  try {
    await new Promise((resolve, reject) => {
      busy.on("error", error => error.code === "EADDRINUSE" ? resolve() : reject(error));
      busy.listen(30142, "127.0.0.1", resolve);
    });
    await start();
    assert.notEqual(active.port, 30142);
  } finally {
    if (busy.listening) busy.close();
  }
  const origin = active.url;
  const second = spawn(executable, [], { cwd, stdio: "inherit", env });
  const kill = setTimeout(() => second.kill(), 8000);
  const [status] = await once(second, "exit").finally(() => clearTimeout(kill));
  assert.equal(status, 0, "Second launch must focus the existing app");
  const connected = execFileSync(bundled, [cli, "--no-open"], { cwd, env, encoding: "utf8", timeout: 15000 });
  assert.ok(connected.includes("Connected to " + origin));
  assert.deepEqual(readRecord(), active);
  console.log("OK port conflict, second launch and CLI reuse");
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

async function stop(existing, force = false) {
  if (app?.pid && app.exitCode === null && app.signalCode === null) {
    const exited = once(app, "exit");
    if (force) app.kill("SIGKILL");
    else {
      try {
        // Ask only the exact child process to perform its normal macOS quit.
        execFileSync("/usr/bin/osascript", ["-l", "JavaScript", "-e",
          'ObjC.import("AppKit"); $.NSRunningApplication.runningApplicationWithProcessIdentifier(' + app.pid + ').terminate'],
        { timeout: 5000 });
      } catch {
        app.kill("SIGTERM");
      }
    }
    const timeout = setTimeout(() => app.kill("SIGKILL"), 8000);
    await exited.finally(() => clearTimeout(timeout));
  }
  if (existing) {
    assert.deepEqual(readRecord(), existing);
    assert.equal((await fetch(existing.url, { signal: AbortSignal.timeout(5000) })).status, 200);
    return;
  }
  // Even on a hard quit, exit-with-app must reap the launcher and server.
  for (let i = 0; i < 100 && records().length; i++) await delay(100);
  assert.deepEqual(records(), [], "Launcher outlived the app");
  if (active) {
    for (const id of [active.pid, active.serverPid]) {
      for (let i = 0; i < 100 && isProcessAlive(id); i++) await delay(100);
      assert.equal(isProcessAlive(id), false, "A desktop process survived quit");
    }
    if (!force) assert.match(fs.readFileSync(log, "utf8"), /\[desktop\] Stopped/);
    active = undefined;
  }
  app = undefined;
}

async function joinCli() {
  const owner = spawn(bundled, [cli, "--port", "0", "--no-open"], { cwd, stdio: "inherit", env });
  await once(owner, "spawn");
  try {
    for (let i = 0; i < 200 && !records().length; i++) await delay(100);
    const existing = readRecord();
    assert.equal(existing.pid, owner.pid);
    assert.equal(await start(existing), existing.url);
    await stop(existing);
    console.log("OK desktop joined CLI service and quit without stopping it");
  } finally {
    if (owner.exitCode === null && owner.signalCode === null) {
      const exited = once(owner, "exit");
      owner.kill();
      await exited;
    }
  }
}

try {
  await check();
  await stop();
  await start();
  await stop(undefined, true);
  console.log("OK normal quit and forced exit without orphaned servers");
  await joinCli();
} catch (error) {
  if (fs.existsSync(log)) console.error(fs.readFileSync(log, "utf8"));
  throw error;
} finally {
  await stop(undefined, true).finally(() => fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 }));
}

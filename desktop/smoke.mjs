// Exercise a real release payload separately from any running Pi WB Desktop. No
// provider credentials, user sessions, persistent projects or model requests.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const source = process.argv[2] || fileURLToPath(new URL("./out/Pi WB Desktop.app", import.meta.url));
const resources = path.resolve(source, "Contents/Resources");
const temp = fs.mkdtempSync("/private/tmp/pi-wb-smoke-");
const runtime = path.join(temp, "payload");
const cwd = path.join(temp, "project");
let launcher;

async function freePort() {
  const listener = net.createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  return port;
}

async function signIn(child) {
  const lines = createInterface({ input: child.stdout });
  try {
    for await (const line of lines) {
      if (line.startsWith("PI_DESKTOP_SESSION=")) return line.split("=")[1];
    }
    throw new Error("Launcher exited before authentication");
  } finally {
    lines.close();
    child.stdout.resume();
  }
}

async function check() {
  fs.mkdirSync(cwd);
  fs.writeFileSync(path.join(cwd, "test.txt"), "desktop-test");
  execFileSync("/bin/cp", ["-cR", path.join(resources, "payload"), runtime]);
  const port = await freePort();
  const origin = "http://127.0.0.1:" + port;
  launcher = spawn(path.join(runtime, "node/bin/node"), [
    "-r", path.join(runtime, "exit-with-app.cjs"), "-r", path.join(resources, "bootstrap.cjs"),
    path.join(runtime, "app/node_modules/@littlecabbage/pi-wb-desktop/bin/pi-web.js"),
    "--hostname", "127.0.0.1", "--port", String(port), "--no-open",
  ], {
    cwd, stdio: ["ignore", "pipe", "inherit"],
    env: {
      HOME: temp, SHELL: "/bin/sh", PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
      PI_CODING_AGENT_DIR: path.join(temp, "agent"), NEXT_TELEMETRY_DISABLED: "1",
      PI_WB_APP_PID: String(process.pid), PI_WB_DESKTOP_PORT: String(port),
    },
  });
  const timeout = setTimeout(() => launcher.kill(), 55000);
  const token = await signIn(launcher).finally(() => clearTimeout(timeout));
  const request = async (url, body, method = body ? "POST" : "GET") => {
    const response = await fetch(origin + url, {
      method, redirect: "manual", signal: AbortSignal.timeout(16000),
      headers: { cookie: "pi_wb_session=" + token, origin, "content-type": "application/json" },
      body: body && JSON.stringify(body),
    });
    assert.equal(response.status, 200, method + " " + url + " returned " + response.status);
    return response;
  };
  assert.ok(fs.existsSync(path.join(temp, "agent", "pi-wb-run", launcher.pid + ".json")));
  assert.equal((await fetch(origin + "/api/sessions")).status, 401);
  assert.equal((await fetch(origin + "/api/sessions", {
    headers: { cookie: "pi_web_session=" + token },
  })).status, 401);
  const status = await (await request("/api/web-auth")).json();
  assert.deepEqual(status, { enabled: true, authenticated: true });
  assert.match(await (await request("/")).text(), /Pi WB Desktop/);
  const { sessions } = await (await request("/api/sessions?summary=1")).json();
  assert.equal(sessions.length, 0);
  console.log("OK authentication, home, empty isolated session list");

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

try {
  await check();
} finally {
  if (launcher && launcher.exitCode === null && launcher.signalCode === null) {
    const exited = once(launcher, "exit");
    launcher.kill("SIGTERM");
    await exited;
  }
  fs.rmSync(temp, { recursive: true, force: true });
}

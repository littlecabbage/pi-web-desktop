import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const preload = fileURLToPath(new URL("../../apps/desktop/bootstrap.cjs", import.meta.url));

// Exercise the same synchronous Windows preload on each CI host. Simulate
// only the platform and netstat output. The pipe, page and listener are real.
const childSource = String.raw`
  const [preload, port, serverPid, reportedPid] = process.argv.slice(1);
  Object.defineProperty(process, "platform", { value: "win32" });
  const assert = require("node:assert/strict");
  require("node:child_process").execFileSync = (file, args) => {
    assert.ok(file.endsWith("netstat.exe"));
    assert.deepEqual(args, ["-ano", "-p", "TCP"]);
    return " TCP 127.0.0.1:" + port + " 0.0.0.0:0 LISTENING " + reportedPid;
  };
  require(preload);
  assert.equal(process.env.PI_WEB_DESKTOP_PORT, undefined);
  assert.equal(process.env.PI_DESKTOP_READY_ID, undefined);
  process.emit("pi-web-desktop-ready", {
    protocol: 1, owner: "cli", pid: process.ppid, serverPid: Number(serverPid), reused: true,
    hostname: "127.0.0.1", port: Number(port), url: "http://127.0.0.1:" + port, startedAt: new Date().toISOString(),
  });
`;

async function launch(t, permit, mismatch = false) {
  const root = mkdtempSync(join(tmpdir(), "Pi 中文 "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  let requests = 0;
  const server = createServer((req, res) => {
    requests++;
    res.end("<html>Pi Web Desktop</html>");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const { port } = server.address();
  const child = spawn(process.execPath, ["-e", childSource, preload, String(port), String(process.pid),
    String(mismatch ? process.pid + 1 : process.pid)], {
    cwd: root, windowsHide: true, timeout: 10000,
    env: { ...process.env, LOCALAPPDATA: root, PI_WEB_DESKTOP_PORT: "30142", PI_DESKTOP_READY_ID: "launch-id" },
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", data => { stdout += data; });
  child.stderr.on("data", data => { stderr += data; });
  child.stdin.end(Buffer.from(permit));
  const [code] = await once(child, "close");
  assert.deepEqual(readdirSync(root), [], "Must not copy or modify the runtime on startup");
  return { code, stdout, stderr, port, requests };
}

test("the Windows preload waits for job assignment before launching any service", async t => {
  for (const permit of [[], [0]]) {
    const result = await launch(t, permit);
    assert.notEqual(result.code, 0);
    assert.match(result.stderr, /not assigned to a job/);
    assert.equal(result.requests, 0);
    assert.equal(result.stdout, "");
  }
});

test("Windows verifies the actual listener PID and home before reporting a shared port", async t => {
  const mismatch = await launch(t, [1], true);
  assert.notEqual(mismatch.code, 0);
  assert.match(mismatch.stderr, /Unexpected desktop listener/);
  assert.equal(mismatch.requests, 0);
  assert.equal(mismatch.stdout, "");
  const result = await launch(t, [1]);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(result.requests, 1);
  assert.equal(result.stdout.trim(), "PI_DESKTOP_READY=launch-id:" + result.port);
});

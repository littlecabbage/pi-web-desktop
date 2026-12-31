import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export function testEnvironment(home) {
  return {
    PATH: process.env.PATH, HOME: home, USERPROFILE: home, TMPDIR: home, PI_CODING_AGENT_DIR: join(home, "agent"),
    PI_WEB_DESKTOP_SKIP_VERSION_CHECK: "1", NEXT_TELEMETRY_DISABLED: "1",
  };
}

// The caller owns the temporary home and its fixture files. Check which home
// answered before allowing the test to send any mutations.
export async function withProductionCli(target, home, run, log = process.stderr, environment = {}) {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise(done => probe.close(done));
  const base = "http://127.0.0.1:" + port;
  const server = spawn(process.execPath, [join(target, "bin/pi-web.js"), "--no-open", "-H", "127.0.0.1", "-p", String(port)], {
    env: { ...testEnvironment(home), ...environment }, cwd: target, stdio: ["ignore", "pipe", "pipe"],
  });
  const exited = once(server, "close");
  server.stdout.pipe(log, { end: false });
  server.stderr.pipe(log, { end: false });
  try {
    for (const deadline = Date.now() + 30000; Date.now() < deadline; await delay(100)) {
      assert.equal(server.exitCode, null, "CLI exited before startup");
      const reply = await fetch(base + "/api/cwd/browse?path=~", { redirect: "error", signal: AbortSignal.timeout(5000) }).catch(error => {
        if (error.cause?.code !== "ECONNREFUSED") throw error;
      });
      if (!reply) continue;
      assert.equal(reply.status, 200);
      assert.equal((await reply.json()).path, home, "Unexpected CLI home");
      return await run(base, server.pid);
    }
    throw new Error("CLI readiness timeout");
  } finally {
    server.kill();
    const force = setTimeout(() => server.kill("SIGKILL"), 10000);
    const [, signal] = await exited;
    clearTimeout(force);
    assert.notEqual(signal, "SIGKILL", "CLI failed to stop");
    await assert.rejects(fetch(base + "/", { signal: AbortSignal.timeout(5000) }), error => error.cause?.code === "ECONNREFUSED");
  }
}

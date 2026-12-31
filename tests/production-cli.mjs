import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

// Both old and current packages expose the same CLI path. Include the compiled
// service and web entry when present, even for two builds sharing a version.
export function productionBuild(root) {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  assert.equal(pkg.name, "@littlecabbage/pi-web-desktop");
  const digest = createHash("sha256").update(pkg.version);
  digest.update(readFileSync(join(root, pkg.bin["pi-web-desktop"])));
  for (const path of ["apps/cli/dist/main.mjs", "apps/server/dist/server.mjs", "apps/web/dist/index.html"]) {
    const file = join(root, path);
    if (existsSync(file)) digest.update(path).update(readFileSync(file));
  }
  return pkg.version + "+" + digest.digest("hex").slice(0, 20);
}

export function testEnvironment(home) {
  return {
    PATH: process.env.PATH, HOME: home, USERPROFILE: home, TMPDIR: home, PI_CODING_AGENT_DIR: join(home, "agent"),
    PI_WEB_DESKTOP_SKIP_VERSION_CHECK: "1",
  };
}

// The caller owns the temporary home and its fixture files. Check which home
// answered before allowing the test to send any mutations.
export async function withProductionCli(target, home, run, log = process.stderr, environment = {}, preferredPort = 0) {
  // Reuse the same origin when testing two installations against one browser profile.
  const probe = createServer().listen(preferredPort, "127.0.0.1");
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

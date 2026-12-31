// Run on a Docker host with Buildx and both target architectures enabled.
// No registry push, credentials, published non-loopback ports or host mounts.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = resolve(import.meta.dirname, "../..");
const docker = (...args) => execFileSync("docker", args, {
  cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"],
}).trim();

export function loopbackOrigin(ports) {
  assert.deepEqual(Object.keys(ports), ["30141/tcp"]);
  const bindings = ports["30141/tcp"];
  assert.equal(bindings.length, 1);
  const [{ HostIp, HostPort }] = bindings;
  assert.equal(HostIp, "127.0.0.1");
  assert.match(HostPort, /^[1-9]\d{0,4}$/);
  assert.ok(Number(HostPort) <= 65535);
  return "http://127.0.0.1:" + HostPort;
}

export async function checkHome(origin) {
  const get = path => fetch(origin + path, { redirect: "error", signal: AbortSignal.timeout(5000) });
  const page = await get("/");
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Pi Web Desktop/);
  const response = await get("/api/sessions?summary=1");
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).sessions, []);
}

function inspect(id, field) {
  return JSON.parse(docker("inspect", "--format", "{{json ." + field + "}}", id));
}

async function smoke(arch) {
  assert.ok(["amd64", "arm64"].includes(arch), "Expected amd64 or arm64");
  const platform = "linux/" + arch;
  const image = docker("buildx", "build", "--load", "--quiet", "--platform", platform, ".");
  assert.match(image, /^sha256:[a-f0-9]{64}$/);
  const id = docker("run", "--detach", "--platform", platform, "--publish", "127.0.0.1::30141",
    "--env", "PI_WEB_DESKTOP_SKIP_VERSION_CHECK=1", image);
  assert.match(id, /^[a-f0-9]{64}$/);
  try {
    assert.deepEqual(inspect(id, "Mounts"), []);
    const origin = loopbackOrigin(inspect(id, "NetworkSettings.Ports"));
    for (let attempt = 0; ; attempt++) {
      const state = inspect(id, "State");
      assert.ok(state.Running && state.Health.Status !== "unhealthy", "Service did not start");
      if (state.Health.Status === "healthy") break;
      assert.ok(attempt < 120, "Service never became healthy");
      await delay(1000);
    }
    await checkHome(origin);
    const identity = docker("exec", id, "node", "-e", [
      'const assert = require("node:assert/strict")',
      'const fs = require("node:fs")',
      'assert.notEqual(process.getuid(), 0)',
      'assert.equal(fs.existsSync("apps/desktop"), false)',
      'assert.equal(fs.existsSync("node_modules/next"), false)',
      'require("node-pty")',
      'console.log(process.platform + "/" + process.arch)',
    ].join(";"));
    assert.equal(identity, arch === "amd64" ? "linux/x64" : "linux/arm64");
    assert.match(docker("exec", id, "node", "bin/pi-web.js", "status"), /server pid \d+/);
    docker("stop", "--time", "15", id);
    assert.equal(inspect(id, "State.ExitCode"), 0);
    console.log("PASS", platform, origin, "home, API, PTY binding, process status and graceful exit");
  } finally {
    docker("rm", "--force", id);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const arch of process.argv.length > 2 ? process.argv.slice(2) : ["amd64", "arm64"]) await smoke(arch);
}

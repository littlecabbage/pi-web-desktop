// Run after npm run build. Optional argument: CLI package installed separately.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { testEnvironment } from "../production-cli.mjs";

const root = resolve(import.meta.dirname, "../..");
const target = resolve(process.argv[2] ?? root);
const direct = join(target, "apps/server/dist/server.mjs");
const dev = join(root, "bin/dev.mjs");
const cli = join(target, "bin/pi-web.js");
const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-writer-")));
const env = testEnvironment(home);
const alias = join(home, "alias");
const lock = join(alias, "pi-web-desktop-run/writer.lock");
const children = new Set();
const start = ["--no-open", "-p", "0"];

function launch(script, args = ["-p", "0"], directory = alias) {
  const child = spawn(process.execPath, [script, ...args], {
    cwd: home, stdio: ["ignore", "pipe", "pipe"],
    env: { ...env, PI_CODING_AGENT_DIR: directory },
  });
  const run = { child, log: "", closed: false };
  children.add(run);
  for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => { run.log += chunk; });
  run.exit = once(child, "close").then(([code]) => {
    run.closed = true;
    children.delete(run);
    return code;
  });
  return run;
}

async function until(run, condition) {
  const deadline = Date.now() + 20_000;
  while (!condition()) {
    assert.ok(!run.closed && Date.now() < deadline, run.log);
    await delay(50);
  }
}

async function ready(run) {
  const address = () => run.log.match(/"port":(\d+)/)?.[1];
  await until(run, address);
  const url = "http://127.0.0.1:" + address() + "/api/cwd/browse?path=~";
  assert.equal((await (await fetch(url)).json()).path, home);
  assert.ok(existsSync(lock));
  return url;
}

async function rejected(run) {
  await until(run, () => run.closed);
  assert.notEqual(await run.exit, 0, run.log);
  assert.match(run.log, /PI_CODING_AGENT_DIR/);
}

async function ipv6Available() {
  const probe = createServer();
  try {
    probe.listen(0, "::1");
    await once(probe, "listening");
    return true;
  } catch (error) {
    if (!["EADDRNOTAVAIL", "EAFNOSUPPORT"].includes(error.code)) throw error;
    return false;
  } finally {
    probe.close();
  }
}

try {
  mkdirSync(env.PI_CODING_AGENT_DIR);
  symlinkSync(env.PI_CODING_AGENT_DIR, alias, process.platform === "win32" ? "junction" : "dir");
  const service = launch(direct, undefined, env.PI_CODING_AGENT_DIR);
  const serviceUrl = await ready(service);
  await Promise.all([rejected(launch(dev)), rejected(launch(cli, start))]);
  assert.equal((await fetch(serviceUrl)).status, 200);
  service.child.kill("SIGKILL");
  await service.exit;
  const vite = launch(dev);
  const devUrl = await ready(vite);
  await rejected(launch(direct, undefined, env.PI_CODING_AGENT_DIR));
  assert.equal((await fetch(devUrl)).status, 200);
  vite.child.kill();
  await until(vite, () => vite.closed);
  const ipv6 = await ipv6Available();
  const options = [...start, "-H", ipv6 ? "0:0:0:0:0:0:0:1" : "127.0.0.1"];
  const owner = launch(cli, options, env.PI_CODING_AGENT_DIR);
  const host = ipv6 ? "[::1]" : "127.0.0.1";
  await until(owner, () => owner.log.includes("Ready at http://" + host + ":"));
  const joiner = launch(cli, [...start, "-H", host]);
  await until(joiner, () => joiner.closed);
  assert.equal(await joiner.exit, 0, joiner.log);
  assert.ok(joiner.log.includes("Connected to http://" + host + ":"), joiner.log);
  await rejected(launch(direct));
  const stop = launch(cli, ["stop"]);
  await until(stop, () => stop.closed);
  assert.equal(await stop.exit, 0, stop.log);
  await until(owner, () => owner.closed);
  if (process.platform !== "win32") assert.ok(!existsSync(lock));
  console.log("PASS one writer across standalone, dev and CLI, symlink alias, crash recovery, CLI reuse",
    ipv6 ? "and IPv6 normalization" : "(IPv6 unavailable)");
} finally {
  for (const run of children) run.child.kill();
  await Promise.all([...children].map(run => run.exit));
  rmSync(home, { recursive: true, force: true });
}

// node tests/contracts/p6-1-cli.mjs <installed package> <report directory>
// Uses only disposable profiles. The opener shim drives a separate Google Chrome
// profile and leaves the user's default browser unchanged.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { testEnvironment } from "../production-cli.mjs";

const [target, output] = process.argv.slice(2).map(arg => resolve(arg));
const entry = join(target, "bin/pi-web.js");
const pkg = JSON.parse(readFileSync(join(target, "package.json"), "utf8"));
assert.equal(pkg.name, "@littlecabbage/pi-web-desktop");
assert.equal(pkg.bin["pi-web-desktop"], "bin/pi-web.js");
assert.ok(!pkg.dependencies.next && !pkg.workspaces);
for (const name of ["apps/cli/dist/main.mjs", "apps/server/dist/server.mjs", "apps/web/dist/index.html"]) {
  assert.ok(existsSync(join(target, name)), name);
}
mkdirSync(output, { recursive: true });
const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-web-cli-")));
const alias = join(home, "agent-alias");
const env = { ...testEnvironment(home), PI_WEB_DESKTOP_PASSWORD: "obsolete", PI_WEB_PASSWORD: "obsolete" };
const dir = join(env.PI_CODING_AGENT_DIR, "pi-web-desktop-run");
const desktop = join(home, "desktop.cjs");
const children = new Set();
const results = [];
const names = () => readdirSync(dir).filter(name => name.endsWith(".json"));
const read = file => JSON.parse(readFileSync(file, "utf8"));
const gone = pid => {
  try { process.kill(pid, 0); return false; }
  catch (error) { if (error.code !== "ESRCH") throw error; return true; }
};

async function until(check, label, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (!await check()) {
    assert.ok(Date.now() < deadline, label + "\n" + JSON.stringify(results));
    await delay(50);
  }
}

function command(args, options = {}) {
  const argv = [...(options.desktop ? ["-r", desktop] : []), entry, ...args];
  const child = spawn(process.execPath, argv, {
    cwd: home, env: { ...env, ...options.env }, stdio: ["ignore", "pipe", "pipe"],
  });
  children.add(child);
  const log = { args, desktop: options.desktop, pid: child.pid, stdout: "", stderr: "", ended: false };
  results.push(log);
  child.stdout.on("data", data => { log.stdout += data; });
  child.stderr.on("data", data => { log.stderr += data; });
  const exit = once(child, "close").then(([code, signal]) => {
    Object.assign(log, { code, signal, ended: true });
    children.delete(child);
    return log;
  });
  return { child, log, exit };
}

async function run(args, code = 0, options = {}) {
  const proc = command(args, options);
  await until(() => proc.log.ended, "CLI timeout");
  assert.equal(proc.log.code, code, JSON.stringify(proc.log));
  return proc.log;
}

async function waitForRecord(proc) {
  await until(() => proc.log.ended || proc.log.stdout.includes("Ready at "), "No verified homepage");
  assert.ok(!proc.log.ended, JSON.stringify(proc.log));
  assert.deepEqual(names(), [proc.child.pid + ".json"]);
  const record = read(join(dir, names()[0]));
  assert.equal(record.pid, proc.child.pid);
  assert.notEqual(record.serverPid, record.pid);
  assert.ok(record.serverPid > 0 && !gone(record.serverPid));
  return record;
}

async function open(url) {
  if (process.platform === "win32") return;
  const opener = join(home, process.platform === "darwin" ? "open" : "xdg-open");
  const captured = join(home, "chrome.json");
  writeFileSync(opener, [
    "#!/usr/bin/env node",
    "(async () => {",
    "  const { chromium } = await import(" + JSON.stringify(import.meta.resolve("playwright")) + ");",
    "  const browser = await chromium.launch({channel:'chrome'});",
    "  const page = await browser.newPage();",
    "  const reply = await page.goto(process.argv[2], {waitUntil:'domcontentloaded'});",
    "  const result = { status: reply.status(), url: reply.url() };",
    "  await browser.close();",
    "  require('node:fs').writeFileSync(" + JSON.stringify(captured) + ", JSON.stringify(result));",
    "})();",
  ].join("\n"), { mode: 0o700 });
  await run(["open"], 0, { env: { PATH: home + ":" + env.PATH } });
  await until(() => existsSync(captured), "Chrome opener failed");
  assert.deepEqual(read(captured), { status: 200, url: url + "/" });
}

try {
  mkdirSync(dir, { recursive: true });
  symlinkSync(env.PI_CODING_AGENT_DIR, alias, process.platform === "win32" ? "junction" : "dir");
  writeFileSync(desktop, "process.once('pi-web-desktop-ready', record => console.log('desktop:' + JSON.stringify(record)));");
  assert.equal((await run(["version"])).stdout.trim(), pkg.version);
  const port = createServer().listen(0, "127.0.0.1");
  await once(port, "listening");
  try {
    const conflict = await run(["--no-open", "-p", String(port.address().port)], 1, { env: { PI_WEB_HOSTNAME: "0.0.0.0" } });
    assert.match(conflict.stderr, /Ignoring non-loopback PI_WEB_HOSTNAME/);
    assert.match(conflict.stderr, /in use by another program/);
    assert.deepEqual(names(), []);
  } finally {
    port.close();
  }
  const start = ["--no-open", "-p", "0"];
  const candidates = [command(start), command(start, { env: { PI_CODING_AGENT_DIR: alias } })];
  await until(() => candidates.some(proc => proc.log.ended), "Competing starts did not converge");
  const owner = candidates.find(proc => !proc.log.ended);
  assert.ok(owner);
  const record = await waitForRecord(owner);
  assert.equal(record.owner, "cli");
  const joined = candidates.find(proc => proc !== owner).log;
  assert.equal(joined.code, 0);
  assert.ok(joined.stdout.includes("Connected to " + record.url));
  const status = await run(["status"]);
  assert.ok(status.stdout.includes("server pid " + record.serverPid));
  await open(record.url);
  const mismatch = await run(start, 1, { env: { PI_WEB_DESKTOP_ALLOWED_HOSTS: "changed.invalid" } });
  assert.match(mismatch.stderr, /PI_CODING_AGENT_DIR/);
  const file = join(dir, record.pid + ".json");
  for (const altered of ["{bad", JSON.stringify({ ...record, serverPid: process.pid }), JSON.stringify({ ...record, port: 9 })]) {
    writeFileSync(file, altered);
    await run(["stop"], 1);
    assert.ok(!gone(record.serverPid));
  }
  writeFileSync(file, JSON.stringify(record));
  const joining = command(start, { desktop: true });
  await until(() => joining.log.stdout.includes('"reused":true'), "Desktop did not connect");
  joining.child.kill();
  await joining.exit;
  assert.ok(!gone(record.serverPid));
  const stream = await fetch(record.url + "/api/terminal/events?t=missing", { signal: AbortSignal.timeout(15000) });
  assert.equal(stream.status, 200);
  const reader = stream.body.getReader();
  await reader.read();
  await run(["stop", "-p", String(record.port)]);
  assert.equal((await owner.exit).code, 0);
  assert.ok(gone(record.serverPid));
  await reader.cancel().catch(() => {});
  assert.deepEqual(names(), []);
  assert.ok(!existsSync(join(dir, "writer.lock")));
  const app = command(start, { desktop: true });
  const desktopRecord = await waitForRecord(app);
  assert.equal(desktopRecord.owner, "desktop");
  assert.ok((await run(["--no-open"])).stdout.includes("Connected to " + desktopRecord.url));
  assert.match((await run(["stop"], 1)).stderr, /Quit the desktop app/);
  assert.ok(!gone(desktopRecord.serverPid));
  app.child.kill();
  await app.exit;
  assert.ok(gone(desktopRecord.serverPid));
  const crash = command(start);
  const lost = await waitForRecord(crash);
  crash.child.kill("SIGKILL");
  await crash.exit;
  await until(() => gone(lost.serverPid), "Orphaned server");
  const recovery = command(start);
  const restored = await waitForRecord(recovery);
  assert.notEqual(restored.id, lost.id);
  await run(["stop"]);
  await recovery.exit;
  assert.ok(gone(restored.serverPid));
  assert.deepEqual(names(), []);
  console.log("PASS CLI version, conflicts, alias race, status, open, incompatible and corrupt records, SSE stop, desktop sharing and crash recovery");
} finally {
  for (const child of children) child.kill();
  await Promise.all([...children].map(child => once(child, "close")));
  writeFileSync(join(output, "launches.json"), JSON.stringify(results, null, 2));
  rmSync(home, { recursive: true, force: true });
}

"use strict";
/* eslint-disable @typescript-eslint/no-require-imports -- Node loads this CommonJS preload synchronously. */

// Preload in the pi-web-desktop launcher only. Keep the regular launcher in charge of
// Next, preview-secret rotation, run records, signal forwarding and IPC.
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");

const host = "127.0.0.1";

function mergeLoginEnvironment(target, env) {
  for (const [key, value] of Object.entries(env)) {
    if (/^(PI_WEB_|PI_DESKTOP_|PORT$|HOSTNAME$|NODE_OPTIONS$|NODE_PATH$|DYLD_|PWD$|OLDPWD$|SHLVL$|_$|HOME$)/i.test(key)) continue;
    if (key === "PI_CODING_AGENT_DIR" && target[key]) continue;
    target[key] = value;
  }
}

function loginEnvironment() {
  // Finder launches with a minimal PATH. Load the tool paths from the login shell.
  const marker = "__PI_WEB_DESKTOP_ENV__";
  try {
    const output = execFileSync(process.env.SHELL || "/bin/zsh", [
      "-ilc", `"$PI_WEB_DESKTOP_NODE" -e 'process.stdout.write("${marker}"+JSON.stringify(process.env)+"${marker}")'`,
    ], {
      env: { ...process.env, PI_WEB_DESKTOP_NODE: process.execPath },
      encoding: "utf8", timeout: 5000, killSignal: "SIGKILL", stdio: ["ignore", "pipe", "ignore"],
    });
    mergeLoginEnvironment(process.env, JSON.parse(output.split(marker)[1]));
  } catch {
    console.error("[desktop] Login shell unavailable, using Finder environment");
  }
  process.env.PATH ||= "/usr/bin:/bin:/usr/sbin:/sbin";
  process.env.LANG ||= "en_US.UTF-8";
}

function matchesLauncher(record, port, startedAt) {
  return record?.pid === process.pid && record.port === port && record.hostname === host
    && Number.isSafeInteger(record.nextPid) && record.nextPid > 0
    && Date.parse(record.startedAt) >= startedAt;
}

// netstat -ano lists TCP listeners with a zero peer. Match exact columns,
// including the owner PID, without depending on the localized state name.
function windowsListener(output, port, pid) {
  return output.split(/\r?\n/).some((line) => {
    const fields = line.trim().split(/\s+/);
    return fields.length >= 5 && fields[0] === "TCP" && fields[1] === host + ":" + port
      && fields[2] === "0.0.0.0:0" && fields.at(-1) === String(pid);
  });
}

function ownsListener(port, pid) {
  if (process.platform === "win32") {
    const exe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "netstat.exe");
    const output = execFileSync(exe, ["-ano", "-p", "TCP"], {
      encoding: "utf8", windowsHide: true, timeout: 8000, maxBuffer: 16 * 1024 * 1024,
    });
    return windowsListener(output, port, pid);
  }
  const owner = execFileSync("/usr/sbin/lsof", [
    "-nP", "-a", "-p", String(pid), "-iTCP@" + host + ":" + port,
    "-sTCP:LISTEN", "-F", "p",
  ], { encoding: "utf8", timeout: 4000 });
  return owner.split("\n")[0] === "p" + pid;
}

async function waitForServer(port, startedAt) {
  const { getRunDir } = require(path.join(path.dirname(process.argv[1]), "run-records.js"));
  const file = path.join(getRunDir(), process.pid + ".json");
  for (let i = 0; i < 300; i++) {
    await delay(100);
    let record;
    try {
      record = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
      if (error.code === "ENOENT" || error instanceof SyntaxError) continue;
      throw error;
    }
    if (!matchesLauncher(record, port, startedAt)) continue;
    // A port probe alone would also accept another application on this port.
    if (!ownsListener(port, record.nextPid)) throw new Error("Unexpected listener");
    return;
  }
  throw new Error("Timed out waiting for Pi Web Desktop");
}

function waitForHome(port) {
  return new Promise((resolve, reject) => {
    // Next's "Ready" predates the first render. Wait for the whole page from
    // the verified loopback listener without following redirects or using a proxy.
    const req = http.get({
      host, port, path: "/", agent: false,
      signal: AbortSignal.timeout(process.platform === "win32" ? 30000 : 10000),
    }, (res) => {
      res.on("error", reject);
      res.on("end", () => {
        if (res.statusCode === 200 && res.complete) resolve();
        else reject(new Error("Desktop home unavailable (" + res.statusCode + ")"));
      });
      res.resume();
    });
    req.on("error", reject);
  });
}

async function bootstrap(port) {
  if (process.platform === "darwin") loginEnvironment();
  process.env.PATH = [process.env.PATH, path.dirname(process.execPath)].filter(Boolean).join(path.delimiter);
  process.env.PI_WEB_DESKTOP_HOSTNAME = host;
  process.env.PI_WEB_DESKTOP_NO_OPEN = "1";
  await waitForServer(port, Date.now());
  await waitForHome(port);
  process.stdout.write("\nPI_DESKTOP_READY=" + port + "\n");
}

const desktopPort = process.env.PI_WEB_DESKTOP_PORT;
if (desktopPort) {
  // This preload runs synchronously before the CLI. Its port is passed explicitly
  // via --port; neither the CLI's default nor any subprocess should inherit it.
  delete process.env.PI_WEB_DESKTOP_PORT;
  if (process.platform === "win32") {
    // Do not let the CLI spawn anything until our parent owns the entire tree.
    // This must throw synchronously on EOF, not reject an async bootstrap.
    const permit = Buffer.alloc(1);
    if (fs.readSync(0, permit, 0, 1, null) !== 1 || permit[0] !== 1) {
      throw new Error("Desktop launcher was not assigned to a job");
    }
    const bin = path.dirname(process.argv[1]);
    const { stageWindowsProject } = require(path.join(bin, "windows-runtime.js"));
    stageWindowsProject(path.dirname(bin), process.env.LOCALAPPDATA);
  }
  bootstrap(Number(desktopPort)).catch((error) => {
    console.error("[desktop] " + error.message);
    process.kill(process.pid, "SIGTERM");
  });
}

module.exports = { matchesLauncher, waitForHome, mergeLoginEnvironment, windowsListener };

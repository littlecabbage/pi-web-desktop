"use strict";
/* eslint-disable @typescript-eslint/no-require-imports -- Node loads this CommonJS preload synchronously. */

// Preload in the pi-web-desktop launcher only. Keep the regular launcher in charge of
// service ownership, run records, signal forwarding and IPC.
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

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
  if (record?.protocol !== 1 || record.hostname !== host ||
      !Number.isSafeInteger(record.port) || record.port < 1 || record.port > 65535 ||
      record.url !== "http://" + host + ":" + record.port ||
      !Number.isSafeInteger(record.pid) || record.pid <= 0 ||
      !Number.isSafeInteger(record.serverPid) || record.serverPid <= 0 ||
      !Number.isFinite(Date.parse(record.startedAt))) return false;
  // A verified IPC connection can reuse an older service on another port.
  if (record.reused === true) {
    return record.pid !== process.pid && (record.owner === "cli" || record.owner === "desktop");
  }
  return record.reused === false && record.owner === "desktop" && record.pid === process.pid &&
    record.port === port && Date.parse(record.startedAt) >= startedAt;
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

function waitForHome(port) {
  return new Promise((resolve, reject) => {
    // Wait for the whole page from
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

function bootstrap(port) {
  const readyId = process.env.PI_DESKTOP_READY_ID;
  delete process.env.PI_DESKTOP_READY_ID;
  if (!readyId) throw new Error("Missing desktop readiness token");
  const startedAt = Date.now();
  if (process.platform === "darwin") loginEnvironment();
  process.env.PATH = [process.env.PATH, path.dirname(process.execPath)].filter(Boolean).join(path.delimiter);
  process.env.PI_WEB_DESKTOP_HOSTNAME = host;
  process.env.PI_WEB_DESKTOP_NO_OPEN = "1";
  process.once("pi-web-desktop-ready", async (record) => {
    try {
      if (!matchesLauncher(record, port, startedAt) || !ownsListener(record.port, record.serverPid)) {
        throw new Error("Unexpected desktop listener");
      }
      await waitForHome(record.port);
      process.stdout.write("\nPI_DESKTOP_READY=" + readyId + ":" + record.port + "\n");
    } catch (error) {
      console.error("[desktop] " + error.message);
      process.kill(process.pid, "SIGTERM");
    }
  });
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
  }
  bootstrap(Number(desktopPort));
}

module.exports = { matchesLauncher, waitForHome, mergeLoginEnvironment, windowsListener };

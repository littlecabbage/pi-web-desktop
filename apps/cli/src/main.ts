import { spawn } from "node:child_process";
import { type EventEmitter } from "node:events";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { isIP } from "node:net";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { openInBrowser } from "../../../bin/browser-opener.js";
import { childEnv, desktopEnv } from "../../../bin/desktop-env.js";
import { formatReachableAddresses } from "../../../bin/network-addresses.js";
import { isPortInUse, runCommand } from "../../../bin/pi-web-commands.js";
import { getServerNodeArgs } from "../../../bin/pi-web-node-args.js";
import { getHelpText, parseCommandLine } from "../../../bin/pi-web-options.js";
import { ignoreClosedOutput, wireChildProcessLifecycle } from "../../../bin/process-lifecycle.js";
import { getAgentDir, getOpenUrl, isProcessAlive } from "../../../bin/run-records.js";
import { claim, configuration, directory, listInstances, publish, stopInstance, type Instance } from "./instance.ts";

const root = resolve(import.meta.dirname, "../../..");
const entry = join(root, "apps/server/dist/server.mjs");
const desktop = (process as EventEmitter).listenerCount("pi-web-desktop-ready") > 0;

async function home(url: string) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(30000) });
  if (response.status !== 200 || !/^text\/html/i.test(response.headers.get("content-type") ?? "") ||
      !/<html[\s>]/i.test(await response.text())) {
    throw new Error("Pi Web Desktop home unavailable at " + url);
  }
}

function ready(record: Instance, reused: boolean, openBrowser: boolean) {
  console.log((reused ? "Connected to " : "Ready at ") + record.url);
  const reachable = formatReachableAddresses(record.hostname, record.port);
  if (reachable) console.log(reachable);
  if (openBrowser) openInBrowser(record.url);
  if (desktop) (process as EventEmitter).emit("pi-web-desktop-ready", { ...record, reused });
}

function explicitPort() {
  return process.argv.slice(2).some(value => /^(-p|--port(?:=|$))/.test(value)) ||
    desktopEnv("PORT") !== undefined || process.env.PORT !== undefined;
}

// Node compresses IPv6 in server.address(), while CLI arguments may include
// brackets, upper-case digits or an expanded loopback address.
function canonicalHost(name: string) {
  const host = name.replace(/^\[(.*)\]$/, "$1");
  return isIP(host) === 6 ? new URL("http://[" + host + "]").hostname.slice(1, -1) : host;
}

async function launch({ port, hostname: requestedHost, openBrowser }: { port: string; hostname: string; openBrowser: boolean }) {
  const host = canonicalHost(requestedHost);
  if (!isIP(host) && !/^[a-zA-Z0-9._-]+$/.test(host)) throw new Error("Invalid server hostname.");
  const { version, piWebDesktopBuild } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const dir = directory();
  const config = configuration(piWebDesktopBuild ?? version);
  const existing = await claim(dir);
  if (existing) {
    const portConflict = !desktop && explicitPort() && Number(port) !== 0 && Number(port) !== existing.port;
    if (portConflict || canonicalHost(existing.hostname) !== host || existing.version !== version || existing.configuration !== config) {
      throw new Error("Pi Web Desktop already owns this agent directory at " + existing.url +
        ". Connect with pi-web-desktop open or set a separate PI_CODING_AGENT_DIR.");
    }
    await home(existing.url);
    ready(existing, true, openBrowser);
    // The desktop host monitors its launcher. A joining launcher owns no
    // server and never forwards a signal to the original one.
    if (desktop) {
      while (isProcessAlive(existing.pid) && isProcessAlive(existing.serverPid)) await delay(500);
    }
    return;
  }

  if (port !== "0" && await isPortInUse(port, host)) {
    throw new Error("Port " + port + " is in use by another program. Choose --port <port> or free this port to retain browser storage.");
  }
  if (!existsSync(entry) || !existsSync(join(root, "apps/web/dist/index.html"))) {
    throw new Error("Pi Web Desktop service or browser build missing. Reinstall the package.");
  }
  const child = spawn(process.execPath, getServerNodeArgs(entry, ["-p", port, "-H", host]), {
    cwd: root, stdio: ["inherit", "pipe", "inherit", "ipc"], windowsHide: true,
    env: {
      ...childEnv(), PI_CODING_AGENT_DIR: realpathSync(getAgentDir()),
      PI_WEB_DESKTOP_HOSTNAME: host, PI_WEB_DESKTOP_LAUNCHER_IPC: "1",
    },
  });
  wireChildProcessLifecycle(child);
  const output = child.stdout;
  if (!output) throw new Error("Server stdout unavailable.");
  const lines = createInterface({ input: output });
  const timer = setTimeout(() => {
    console.error("Timed out waiting for Pi Web Desktop.");
    process.exit(1);
  }, 60000);
  try {
    // The listener reports its actual port, even for -p 0. Never infer
    // ownership from an arbitrary HTTP answer on the requested port.
    for await (const line of lines) {
      if (!line.startsWith("{")) {
        console.log(line);
        continue;
      }
      const address = JSON.parse(line);
      if (address.pid !== child.pid || !Number.isSafeInteger(address.port) || address.port < 1 || address.port > 65535 ||
          (port !== "0" && address.port !== Number(port)) || (isIP(host) && canonicalHost(address.address) !== host)) {
        throw new Error("Unexpected server process or listening address.");
      }
      const url = getOpenUrl(host, address.port);
      await home(url);
      const record = await publish(dir, {
        serverPid: address.pid, owner: desktop ? "desktop" : "cli", hostname: host, port: address.port,
        url, version, configuration: config,
      });
      ready(record, false, openBrowser);
      lines.close();
      output.pipe(process.stdout, { end: false });
      return;
    }
    throw new Error("Server ended before reporting its listening address.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    child.kill("SIGTERM");
    process.exit(1);
  } finally {
    clearTimeout(timer);
  }
}

export async function main() {
  ignoreClosedOutput();
  const options = parseCommandLine();
  if (options.help) {
    console.log(getHelpText());
    return;
  }
  if (options.command === "start" && "hostname" in options && options.hostname && options.port) {
    if (options.hostnameWarning) console.warn(options.hostnameWarning);
    await launch({ port: options.port, hostname: options.hostname, openBrowser: options.openBrowser !== false });
    return;
  }
  process.exitCode = await runCommand(options, {
    pkgDir: root, list: () => listInstances(directory()), stop: stopInstance,
  });
}

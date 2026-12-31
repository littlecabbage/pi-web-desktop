import { randomUUID, createHash } from "node:crypto";
import { chmodSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { once } from "node:events";
import { createConnection, createServer } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import lockfile from "proper-lockfile";
import { desktopEnv } from "../../../bin/desktop-env.js";
import { getAgentDir, getOpenUrl, getRunDir, isProcessAlive, isRecordProcess, removeRunRecord, writeRunRecord } from "../../../bin/run-records.js";

export interface Instance {
  protocol: 1;
  id: string;
  pid: number;
  serverPid: number;
  owner: "desktop" | "cli";
  port: number;
  hostname: string;
  url: string;
  version: string;
  configuration: string;
  startedAt: string;
}

export function directory() {
  const dir = getRunDir();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const info = lstatSync(dir);
  if (!info.isDirectory() || (process.getuid && info.uid !== process.getuid())) {
    throw new Error("The Pi Web Desktop run directory must belong to the current user.");
  }
  return realpathSync(dir);
}

export function configuration(build: string) {
  // Names that affect trust or session semantics. A packaged core build and a
  // full build with the same version have different build identifiers.
  const values = ["ALLOWED_HOSTS", "FRAME_ANCESTORS", "APP_NAME", "IDLE_TIMEOUT_MS", "SHUTDOWN_DEADLINE_MS"];
  return createHash("sha256").update(JSON.stringify([
    build, realpathSync(getAgentDir()), process.getuid?.(), ...values.map(key => desktopEnv(key)),
  ])).digest("hex");
}

// No public control route. Only the owning launcher can signal its own child.
// Comparing the whole record also prevents a stale PID, swapped port or edited
// owner from authorizing another process to stop a service.
function socketPath(pid: number, id: string) {
  return process.platform === "win32" ? "\\\\.\\pipe\\pi-web-desktop-" + pid + "-" + id : "/tmp/pi-web-desktop-" + pid + "-" + id + ".sock";
}

export async function publish(dir: string, fields: Omit<Instance, "id" | "protocol" | "pid" | "startedAt">) {
  const record: Instance = {
    ...fields, protocol: 1, id: randomUUID(), pid: process.pid, startedAt: new Date().toISOString(),
  };
  const path = socketPath(record.pid, record.id);
  const control = createServer({ allowHalfOpen: true }, socket => {
    let text = "";
    socket.setTimeout(2000, () => socket.destroy());
    socket.on("error", () => socket.destroy());
    socket.on("data", chunk => {
      text += chunk;
      if (text.length > 8192) socket.destroy();
    });
    socket.on("end", () => {
      try {
        const { operation, instance } = JSON.parse(text);
        if (!isDeepStrictEqual(instance, record)) return socket.destroy();
        if (operation === "check") return socket.end("ready");
        if (operation === "stop" && record.owner === "cli") {
          socket.end("stopping", () => process.emit("SIGTERM"));
          return;
        }
      } catch { /* Invalid control message. */ }
      socket.destroy();
    });
  });
  control.listen(path);
  await once(control, "listening");
  process.once("exit", () => {
    control.close();
    removeRunRecord(dir, record.pid);
  });
  if (process.platform !== "win32") chmodSync(path, 0o600);
  writeRunRecord(dir, record);
  return record;
}

async function request(instance: Instance, operation: "check" | "stop") {
  const path = socketPath(instance.pid, instance.id);
  if (process.getuid) {
    const info = lstatSync(path, { throwIfNoEntry: false });
    if (!info?.isSocket() || info.uid !== process.getuid()) return false;
  }
  return new Promise<boolean>(resolve => {
    const client = createConnection(path);
    let result = "";
    client.setTimeout(2000, () => client.destroy());
    client.on("error", () => resolve(false));
    client.once("connect", () => client.end(JSON.stringify({ operation, instance })));
    client.on("data", chunk => { result += chunk; });
    client.once("close", () => resolve(result === (operation === "check" ? "ready" : "stopping")));
  });
}

export async function listInstances(dir: string) {
  const records: Instance[] = [];
  for (const name of readdirSync(dir)) {
    if (!/^[1-9]\d*\.json$/.test(name)) continue;
    const pid = Number(name.slice(0, -5));
    if (!Number.isSafeInteger(pid)) continue;
    const file = join(dir, name);
    let record;
    const info = lstatSync(file, { throwIfNoEntry: false });
    if (!info) continue;
    if (!info.isFile() || (process.getuid && info.uid !== process.getuid())) throw new Error("Untrusted run record");
    try {
      record = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      if (!lstatSync(file, { throwIfNoEntry: false })) continue;
    }
    if (!isProcessAlive(pid)) {
      // A killed launcher loses its IPC link. Wait for the service to finish
      // draining before admitting a replacement, even after a lock timeout.
      if (Number.isSafeInteger(record?.serverPid) && record.serverPid > 0 && isProcessAlive(record.serverPid)) {
        throw new Error("A previous Pi Web Desktop server is still shutting down.");
      }
      if (record?.pid === pid && process.platform !== "win32" && /^[a-f0-9-]{36}$/.test(record.id)) {
        const path = socketPath(record.pid, record.id);
        if (lstatSync(path, { throwIfNoEntry: false })?.isSocket()) rmSync(path, { force: true });
      }
      removeRunRecord(dir, pid);
      continue;
    }
    if (record?.pid !== pid || record.protocol !== 1 || typeof record.id !== "string" ||
        !/^[a-f0-9-]{36}$/.test(record.id) || !Number.isSafeInteger(record.serverPid) || record.serverPid < 1 ||
        typeof record.hostname !== "string" || !Number.isInteger(record.port) || record.port < 1 || record.port > 65535 ||
        record.url !== getOpenUrl(record.hostname, record.port) || !await request(record, "check")) {
      if (!isRecordProcess(pid, "launcher")) continue;
      throw new Error("Cannot verify an existing Pi Web Desktop instance. Stop it before restarting or use a different PI_CODING_AGENT_DIR.");
    }
    records.push(record as Instance);
  }
  return records;
}

export async function stopInstance(instance: Instance): Promise<0> {
  if (instance.owner !== "cli") throw new Error("Quit the desktop app to stop its server.");
  if (!await request(instance, "stop")) throw new Error("The running instance could not be verified.");
  for (let i = 0; i < 100; i++) {
    if (!isProcessAlive(instance.pid) && !isProcessAlive(instance.serverPid)) {
      console.log("Stopped pi-web-desktop on " + instance.url);
      return 0;
    }
    await delay(100);
  }
  throw new Error("Timed out waiting for " + instance.url + " to stop.");
}

export async function claim(dir: string) {
  // Hold the write lock for the service's lifetime. A second launch may
  // connect once the first publishes its verified, fully served home page.
  for (let i = 0; i < 400; i++) {
    let release;
    try {
      release = await lockfile.lock(dir, {
        lockfilePath: join(dir, "writer.lock"), stale: 10000, update: 2000,
      });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ELOCKED") throw error;
    }
    const existing = await listInstances(dir);
    if (existing.length) {
      await release?.();
      if (existing.length !== 1) throw new Error("Multiple services already use this agent directory.");
      return existing[0];
    }
    if (release) return null;
    await delay(125);
  }
  throw new Error("This agent directory is locked. Wait for startup or use a different PI_CODING_AGENT_DIR.");
}

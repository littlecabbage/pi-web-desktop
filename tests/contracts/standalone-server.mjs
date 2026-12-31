import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";

export async function withService(script, cwd, env, run, log = process.stderr) {
  const child = spawn(process.execPath, [script, "-p", "0"], { env, cwd, stdio: ["ignore", "pipe", "pipe"] });
  const exited = once(child, "close");
  child.stdout.pipe(log, { end: false });
  child.stderr.pipe(log, { end: false });
  const guard = setTimeout(() => child.kill(), 30000);
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      if (!line.startsWith("{")) continue;
      const { pid, address, port } = JSON.parse(line);
      assert.equal(pid, child.pid);
      assert.equal(address, "127.0.0.1");
      clearTimeout(guard);
      return await run("http://" + address + ":" + port, pid);
    }
    throw new Error("No candidate startup address");
  } finally {
    clearTimeout(guard);
    child.kill();
    const force = setTimeout(() => child.kill("SIGKILL"), 10000);
    const [code, signal] = await exited;
    clearTimeout(force);
    assert.equal(signal, null, "Candidate did not stop cleanly");
    assert.equal(code, 0);
  }
}

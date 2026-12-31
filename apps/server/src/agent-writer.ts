import { lstatSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import lockfile from "proper-lockfile";
import { ensureRunDirectory } from "../../../bin/run-records.js";

const stale = 10_000;
const update = 2_000;

// All three entry points run this in the process that actually writes. Keep
// the lock until process exit so in-flight session shutdown is covered too.
export async function claimWriter() {
  const dir = ensureRunDirectory();
  const lockfilePath = join(dir, "writer.lock");
  const deadline = Date.now() + stale + update;
  let observed: number | undefined;
  for (;;) {
    try {
      await lockfile.lock(dir, { lockfilePath, stale, update });
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ELOCKED") throw error;
    }
    // A fresh heartbeat identifies a live writer. After SIGKILL there is no
    // heartbeat, so let proper-lockfile recover the stale lock in this launch.
    const stamp = lstatSync(lockfilePath, { throwIfNoEntry: false })?.mtimeMs;
    if ((observed !== undefined && stamp !== undefined && observed !== stamp) || Date.now() >= deadline) {
      throw new Error("Pi Web Desktop is already writing to this agent directory. Stop it first or use another PI_CODING_AGENT_DIR.");
    }
    observed = stamp;
    await delay(200);
  }
}

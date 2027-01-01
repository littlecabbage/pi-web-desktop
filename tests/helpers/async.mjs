import { setImmediate as nextTurn, setTimeout as delay } from "node:timers/promises";

/** Wait for a synchronous condition, with the last observation bounded by elapsed time. */
export async function waitFor(condition, timeoutMs = 10_000, tick = () => delay(20)) {
  const deadline = performance.now() + timeoutMs;
  while (!condition()) {
    if (performance.now() >= deadline) throw new Error(`Timed out after ${timeoutMs} ms waiting for ${condition}`);
    await tick();
  }
}

// Observe short-lived SDK states on every turn. A fixed turn count can run out
// before a timer fires, so the timeout still uses elapsed time.
export function waitForTurn(condition) {
  return waitFor(condition, 10_000, nextTurn);
}

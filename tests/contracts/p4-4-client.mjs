import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { testEnvironment, withProductionCli } from "../production-cli.mjs";
import { withService } from "./standalone-server.mjs";

export async function until(check, description, ms = 10000) {
  const deadline = Date.now() + ms;
  while (!await check()) {
    assert.ok(Date.now() < deadline, description);
    await delay(25);
  }
}

export async function* events(url, signal = AbortSignal.timeout(120000)) {
  const response = await fetch(url, { signal, redirect: "error" });
  assert.equal(response.status, 200, url);
  assert.match(response.headers.get("content-type"), /^text\/event-stream/);
  if (new URL(url).pathname.startsWith("/api/auth/login/")) {
    assert.equal(response.headers.get("cache-control"), "no-cache");
  } else {
    assert.equal(response.headers.get("cache-control"), "no-cache, no-transform");
    assert.equal(response.headers.get("x-accel-buffering"), "no");
  }
  let pending = "";
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    const frames = (pending + chunk).split("\n\n");
    pending = frames.pop();
    for (const frame of frames) {
      if (!frame.startsWith("data: ")) continue;
      const event = JSON.parse(frame.slice(6));
      assert.ok(!["prompt_error", "startup_error", "extension_error"].includes(event.type), frame.slice(0, 500));
      yield event;
    }
  }
}

export async function nextEvent(stream, check = () => true) {
  while (true) {
    const { value, done } = await stream.next();
    assert.ok(!done, "Unexpected SSE disconnect");
    if (check(value)) return value;
  }
}

function client(target, home, base, pid) {
  const cwd = join(home, "workspace");
  async function json(path, body, method = body === undefined ? "GET" : "POST", status = 200) {
    const response = await fetch(base + path, {
      method, redirect: "error", signal: AbortSignal.timeout(20000),
      ...(body !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    const data = await response.json();
    if (response.status !== status) assert.fail(method + " " + path + " " + response.status + " " + JSON.stringify(data).slice(0, 300));
    assert.match(response.headers.get("content-type"), /^application\/json/);
    return data;
  }
  async function shell() {
    const id = randomBytes(16).toString("hex");
    const path = "/api/terminal/" + id;
    const create = { id, cwd, cols: 120, rows: 30 };
    assert.deepEqual(await json("/api/terminal", create), { id });
    assert.deepEqual(await json(path), { id, cwd });
    return {
      id, path, create,
      input: data => json(path, { type: "input", data }),
      resize: (cols, rows) => json(path, { type: "resize", cols, rows }),
      close: () => json(path, undefined, "DELETE"),
    };
  }
  return { target, home, cwd, base, pid, json, shell };
}

export async function withPair(installed, standalone, run) {
  const baseline = realpathSync(installed);
  const service = realpathSync(standalone);
  const root = realpathSync(mkdtempSync(join(tmpdir(), "pi-session-terminal-")));
  const homes = ["baseline", "candidate"].map(side => join(root, side));
  try {
    for (const home of homes) {
      mkdirSync(join(home, "agent", "sessions"), { recursive: true });
      mkdirSync(join(home, "workspace"));
    }
    await withProductionCli(baseline, homes[0], async (base, pid) => {
      await withService(join(service, "server.mjs"), service, testEnvironment(homes[1]), async (url, child) => {
        await run([client(baseline, homes[0], base, pid), client(service, homes[1], url, child)]);
      });
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

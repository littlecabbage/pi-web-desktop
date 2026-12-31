import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { HEARTBEAT_MS, PROBE_PATH, SLOW_MS, TIMEOUT_MS, probeMachine, watchMachines } from "./health.ts";

const address = "https://dev.example.com";

function browser(t) {
  const requests = [];
  globalThis.location = new URL("http://localhost:30141");
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  globalThis.Image = class {
    naturalWidth = 16;
    naturalHeight = 16;
    set src(url) { this.url = url; requests.push(this); }
    removeAttribute(key) { if (key === "src") this.removed = true; }
  };
  t.after(() => {
    delete globalThis.location;
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.Image;
  });
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1000 });
  t.mock.method(performance, "now", () => Date.now());
  return requests;
}

test("the heartbeat checks a bundled image outside the service worker precache", () => {
  const file = readFileSync(new URL("../../../public" + PROBE_PATH, import.meta.url), "utf8");
  assert.match(file, /<svg [^>]*width="16" height="16"/);
  assert.ok(!readFileSync(new URL("../../../public/sw.js", import.meta.url), "utf8").includes(PROBE_PATH));
});

test("measure response time, bypass cached URLs, and mark the slow boundary", async (t) => {
  const requests = browser(t);
  const { signal } = new AbortController();
  for (const latency of [1, SLOW_MS - 1, SLOW_MS]) {
    const result = probeMachine(address, signal);
    const image = requests.at(-1);
    assert.equal(image.referrerPolicy, "no-referrer");
    assert.equal(image.url, address + PROBE_PATH + "?heartbeat=" + Date.now());
    t.mock.timers.tick(latency);
    image.onload();
    assert.deepEqual(await result, { state: latency < SLOW_MS ? "online" : "slow", latency, checkedAt: Date.now() });
  }
});

test("wrong image, load failure, timeout and mixed content have distinct handling", async (t) => {
  const requests = browser(t);
  const { signal } = new AbortController();
  const wrong = probeMachine(address, signal);
  requests[0].naturalWidth = 192;
  requests[0].onload();
  assert.equal((await wrong).state, "unreachable");
  const failed = probeMachine(address, signal);
  requests[1].onerror();
  assert.equal((await failed).state, "unreachable");
  const waiting = probeMachine(address, signal);
  t.mock.timers.tick(TIMEOUT_MS);
  assert.equal((await waiting).state, "timeout");
  assert.equal(requests[2].removed, true);
  assert.equal(requests[2].onload, null);
  location.protocol = "https:";
  assert.equal((await probeMachine("http://dev.example.com", signal)).state, "blocked");
  assert.equal(requests.length, 3);
});

test("aborted draft probes cannot update a different address", async (t) => {
  const requests = browser(t);
  const controller = new AbortController();
  const done = probeMachine(address, controller.signal);
  controller.abort();
  assert.equal(await done, null);
  assert.equal(requests[0].onload, null);
  assert.equal(await probeMachine(address, controller.signal), null);
  assert.equal(requests.length, 1);
});

test("periodic checks pause when hidden, refresh on return or reconnect, and stop on cleanup", async (t) => {
  const requests = browser(t);
  const reports = [];
  const watcher = watchMachines([address], (url, result) => reports.push([url, result.state]));
  assert.equal(requests.length, 1);
  requests[0].onerror();
  await Promise.resolve();
  t.mock.timers.tick(HEARTBEAT_MS - 1);
  assert.equal(requests.length, 1);
  t.mock.timers.tick(1);
  requests[1].onload();
  await Promise.resolve();
  assert.deepEqual(reports, [[address, "unreachable"], [address, "online"]]);
  window.dispatchEvent(new Event("online"));
  assert.equal(requests.length, 3);
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(requests[2].removed, true);
  t.mock.timers.tick(HEARTBEAT_MS * 2);
  assert.equal(requests.length, 3);
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(requests.length, 4);
  watcher.stop();
  assert.equal(requests[3].removed, true);
  window.dispatchEvent(new Event("online"));
  document.dispatchEvent(new Event("visibilitychange"));
  t.mock.timers.tick(HEARTBEAT_MS);
  await Promise.resolve();
  assert.equal(requests.length, 4);
  assert.equal(reports.length, 2);
});

test("manual rechecks supersede in-flight work without leaking stale results or probing unknown hosts", async (t) => {
  const requests = browser(t);
  const results = [];
  const watcher = watchMachines([address], (_, result) => results.push(result.state));
  watcher.recheck("https://different.example.com");
  window.dispatchEvent(new Event("online"));
  assert.equal(requests.length, 1);
  requests[0].onerror();
  watcher.recheck(address);
  requests[1].onload();
  await Promise.resolve();
  assert.deepEqual(results, ["online"]);
  watcher.stop();
});

test("the session restores saved machines once and revokes every listener and probe for five cycles", async t => {
  const { createJiti } = await import("jiti");
  const { createMachineSession } = await createJiti(import.meta.url, { tsconfigPaths: true }).import("./session.ts");
  const requests = browser(t);
  const machine = { name: "Remote", address, icon: "server", mode: "embed" };
  const values = new Map([["pi-web:machines:v1", JSON.stringify([machine])]]);
  window.localStorage = {
    get length() { return values.size; },
    key(i) { return [...values.keys()][i]; },
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  for (let i = 0; i < 5; i++) {
    const control = new AbortController();
    const before = requests.length;
    const session = createMachineSession(control.signal);
    assert.deepEqual(session.snapshot().machines, [machine]);
    assert.equal(session.snapshot().quiet, i === 0);
    session.setQuiet(false);
    assert.equal(requests.length, before + 2);
    requests.at(-1).onload();
    await Promise.resolve();
    assert.equal(session.snapshot().results[address].state, "online");
    control.abort();
    const snapshot = session.snapshot();
    window.dispatchEvent(new Event("storage"));
    window.dispatchEvent(new Event("online"));
    document.dispatchEvent(new Event("visibilitychange"));
    session.recheck(address);
    t.mock.timers.tick(HEARTBEAT_MS * 2);
    assert.equal(requests.length, before + 2);
    assert.equal(session.snapshot(), snapshot);
    assert.equal(session.commit([machine], []), "failed");
    assert.equal(requests.at(-2).removed, true);
  }
  assert.deepEqual(JSON.parse(values.get("pi-web-desktop:machines:v1")), [machine]);
});

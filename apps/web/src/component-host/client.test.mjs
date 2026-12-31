import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as settle } from "node:timers/promises";
import { createComponentHost } from "./client.ts";

const Panel = () => null;
const entry = (id, activate = () => Panel) => ({
  id, protocol: 1, capabilities: ["panel"], load: async () => ({ activate }),
});

function mount(t, entries, options = {}) {
  const components = entries.map(({ id, protocol, capabilities }) => ({ id, protocol, capabilities, enabled: true }));
  options.configure?.(components);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, { method, body }) => {
    assert.equal(url, "/api/components");
    const data = body && JSON.parse(body);
    calls.push({ method, data });
    if (method === "POST") return Response.json({ result: data.input });
    if (method === "PUT") {
      if (options.rejectWrites) return new Response(null, { status: 500 });
      components.find(item => item.id === data.id).enabled = data.enabled;
    }
    return Response.json({ components });
  });
  const host = createComponentHost(entries, options.timeoutMs);
  const dispose = host.start();
  if (dispose) t.after(dispose);
  return { host, calls, states: () => host.snapshot().map(item => item.state) };
}

test("an empty manifest needs no settings request or activation", t => {
  const { host, calls } = mount(t, []);
  assert.equal(host.snapshot(), host.serverSnapshot());
  assert.deepEqual(calls, []);
});

test("disabled, absent and mismatched entries never import their modules", async t => {
  const load = t.mock.fn();
  const entries = ["disabled", "version", "capability", "absent"].map(id => ({ ...entry(id), load }));
  const { states } = mount(t, entries, {
    configure(list) {
      list[0].enabled = false;
      list[1].protocol = 2;
      list[2].capabilities = [];
      list.pop();
    },
  });
  await settle();
  assert.deepEqual(states(), ["disabled", "unavailable", "unavailable", "unavailable"]);
  assert.equal(load.mock.callCount(), 0);
});

test("import, activation and rendering failures release only their own resources", async t => {
  const signals = {};
  const { states, host } = mount(t, [
    { ...entry("import"), load: async () => { throw new Error("Missing chunk"); } },
    entry("activate", ({ signal }) => { signals.activate = signal; throw new Error("Activation"); }),
    entry("render", ({ signal }) => { signals.render = signal; return Panel; }),
    entry("ready", ({ signal }) => { signals.ready = signal; return Panel; }),
  ]);
  await settle();
  assert.deepEqual(states(), ["failed", "failed", "ready", "ready"]);
  host.fail("render");
  assert.deepEqual(states(), ["failed", "failed", "failed", "ready"]);
  assert.ok(signals.activate.aborted && signals.render.aborted);
  assert.equal(signals.ready.aborted, false);
  assert.equal(host.snapshot()[3].contributions?.Panel, Panel);
});

test("timeout aborts activation while another panel mounts, then drops a late result", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const late = Promise.withResolvers();
  let signal;
  const { states, host } = mount(t, [
    entry("slow", context => { signal = context.signal; return late.promise; }),
    entry("fast"),
  ], { timeoutMs: 100 });
  await settle();
  assert.deepEqual(states(), ["loading", "ready"]);
  t.mock.timers.tick(100);
  assert.equal(signal.aborted, true);
  late.resolve(Panel);
  await settle();
  assert.deepEqual(states(), ["failed", "ready"]);
  assert.equal(host.snapshot()[0].contributions?.Panel, undefined);
});

test("disabling during import prevents a late activation after re-enabling", async t => {
  const late = Promise.withResolvers();
  const activate = t.mock.fn(() => Panel);
  let first = true;
  const { host, states } = mount(t, [{
    ...entry("probe"),
    load() {
      if (!first) return Promise.resolve({ activate });
      first = false;
      return late.promise;
    },
  }]);
  await settle();
  await host.setEnabled("probe", false);
  await host.setEnabled("probe", true);
  late.resolve({ activate });
  await settle();
  assert.deepEqual(states(), ["ready"]);
  assert.equal(activate.mock.callCount(), 1);
});

test("only an active declared server capability can call its component", async t => {
  const contexts = [];
  const remember = context => { contexts.push(context); return Panel; };
  const { host, calls } = mount(t, [
    entry("panel", remember),
    { ...entry("server", remember), capabilities: ["panel", "call"] },
  ]);
  await settle();
  const [panel, server] = contexts;
  await assert.rejects(panel.call("bad"), /denied/);
  assert.equal(await server.call("ping"), "ping");
  await host.setEnabled("server", false);
  assert.ok(server.signal.aborted);
  await assert.rejects(server.call("late"), /denied/);
  assert.deepEqual(calls.filter(item => item.method === "POST").map(item => item.data), [
    { id: "server", protocol: 1, capability: "call", input: "ping" },
  ]);
});

test("a failed settings write keeps the live panel and shows a save error", async t => {
  const { host, states } = mount(t, [entry("live")], { rejectWrites: true });
  await settle();
  await host.setEnabled("live", false);
  assert.deepEqual(states(), ["ready"]);
  assert.equal(host.snapshot()[0].contributions?.Panel, Panel);
  assert.equal(host.snapshot()[0].saveError, true);
});

test("a remount ignores the previous request and unmount cleans the active panel", async t => {
  const previous = Promise.withResolvers();
  let reads = 0;
  const list = { components: [{ id: "probe", protocol: 1, capabilities: ["panel"], enabled: true }] };
  t.mock.method(globalThis, "fetch", async () => ++reads === 1 ? previous.promise : Response.json(list));
  const signals = [];
  const host = createComponentHost([entry("probe", ({ signal }) => { signals.push(signal); return Panel; })]);
  const stopFirst = host.start();
  stopFirst();
  const stopSecond = host.start();
  previous.resolve(Response.json(list));
  await settle();
  assert.equal(signals.length, 1);
  stopSecond();
  assert.equal(signals[0].aborted, true);
  assert.deepEqual(host.snapshot(), []);
});

test("contributions and native tunnel grants belong to one active component lifetime", async t => {
  const commands = [];
  const contexts = [];
  const shell = { piDesktopTunnel: (...args) => commands.push(args) };
  shell.top = shell;
  globalThis.window = shell;
  t.after(() => { delete globalThis.window; });
  const Sidebar = () => null;
  const install = context => { contexts.push(context); return { Sidebar }; };
  const { host } = mount(t, [
    entry("panel", install), { ...entry("allowed", install), capabilities: ["panel", "tunnel"] },
  ]);
  await settle();
  assert.equal(contexts[0].openTunnel, undefined);
  assert.equal(host.snapshot()[1].contributions.Sidebar, Sidebar);
  const address = "http://localhost:1234";
  contexts[1].openTunnel(address);
  await host.setEnabled("allowed", false);
  assert.equal(host.snapshot()[1].contributions, undefined);
  contexts[1].openTunnel(address);
  assert.deepEqual(commands, [["allowed", address], ["allowed"]]);
});

test("embedded views never receive a native tunnel grant", async t => {
  globalThis.window = { top: {}, piDesktopTunnel() { assert.fail(); } };
  t.after(() => { delete globalThis.window; });
  const activate = t.mock.fn(() => Panel);
  mount(t, [{ ...entry("embedded", activate), capabilities: ["panel", "tunnel"] }]);
  await settle();
  assert.equal(activate.mock.calls[0].arguments[0].openTunnel, undefined);
});

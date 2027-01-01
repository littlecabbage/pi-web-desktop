import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { machineOpening, desktopTunnel, blankMachine, MACHINE_KEY, machineDirty, machineError, machineOrigin, normalizeMachine, readMachines, storeMachines, suggestedOrigin, moveMachine, sameMachines } = await jiti.import("./machines.ts");

const local = "http://127.0.0.1:30141";
const dev = { ...blankMachine, name: "开发机", address: "https://dev.example.com" };
const storageOf = () => {
  const values = new Map();
  return { values, storage: { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) } };
};

test("Pi Web origins support named hosts, loopback tunnels and IPv6", () => {
  assert.equal(machineOrigin("  https://DEV.Example.com:443/ "), dev.address);
  assert.equal(machineOrigin("http://127.0.0.1:30142/"), "http://127.0.0.1:30142");
  assert.equal(machineOrigin("http://[::1]:30142"), "http://[::1]:30142");
});

test("addresses without a scheme default to HTTP for testing and storage", () => {
  const draft = { ...dev, address: " 100.95.231.24:30141/ " };
  const saved = { ...dev, address: "http://100.95.231.24:30141" };
  assert.equal(machineOrigin(draft.address), saved.address);
  assert.equal(machineOrigin("DEV.Example.com"), "http://dev.example.com");
  assert.equal(machineOrigin("dev:30141"), "http://dev:30141");
  assert.equal(machineOrigin("开发机.local:30141"), new URL("http://开发机.local:30141").origin);
  assert.equal(machineOrigin("dev_box.lan."), "http://dev_box.lan.");
  assert.equal(machineOrigin("[::1]:30142"), "http://[::1]:30142");
  assert.equal(machineError(draft, [saved], local), "duplicate");
  const { values, storage } = storageOf();
  assert.equal(storeMachines(storage, [draft]), true);
  assert.deepEqual(JSON.parse(values.get(MACHINE_KEY)), [saved]);
});

test("only an origin can become a shortcut", () => {
  for (const url of ["", "https:", "javascript:alert(1)", "data:text/html,test", "file:///test",
    "//dev", "https://user:password@dev", "https://@dev", "https://dev:70000",
    "http://dev/?token=test", "https://dev#token", "https://dev/login", "https://dev\\test",
    "dev:70000", "dev:0", ".", "bad..host", "!!!", "user:password@dev", "dev:30141/?token=test", "dev:30141/login"]) {
    assert.equal(machineOrigin(url), null, url);
  }
});

test("reject blank names, self, and duplicates after URL normalization", () => {
  assert.equal(machineError({ ...dev, name: "  " }, [], local), "missingName");
  assert.equal(machineError({ ...dev, address: local + "/" }, [], local), "duplicate");
  assert.equal(machineError({ ...dev, address: "127.0.0.1:30141" }, [], local), "duplicate");
  assert.equal(machineError({ ...dev, address: "https://Dev.example.com:443/" }, [dev], local), "duplicate");
  assert.equal(machineError({ ...dev, name: "new" }, [], local), null);
});

test("alias problems never reject a machine", () => {
  assert.equal(machineError({ ...dev, alias: "太长太长太长" }, [], local), null);
  assert.equal(machineError({ ...dev, alias: "a\u0007b" }, [], local), null);
});

test("saved settings round-trip without importing arbitrary fields or broken records", () => {
  const { values, storage } = storageOf();
  assert.equal(storeMachines(storage, [dev]), true);
  assert.deepEqual(readMachines(storage, local), [dev]);
  values.set(MACHINE_KEY, JSON.stringify([null, { ...dev, secret: "ignored" }, dev, { ...dev, mode: "bad" },
    { ...dev, address: "file:///tmp" }, { ...dev, address: "http://test", icon: "bad" }]));
  assert.deepEqual(readMachines(storage, local), [dev]);
  assert.equal(storeMachines(storage, []), true);
  assert.deepEqual(readMachines(storage, local), []);
});

test("old records without alias still read, and a bad alias only drops that field", () => {
  const { values, storage } = storageOf();
  values.set(MACHINE_KEY, JSON.stringify([
    dev,
    { ...dev, address: "https://a.example.com", alias: 7 },
    { ...dev, address: "https://b.example.com", alias: "太长太长太长" },
    { ...dev, address: "https://c.example.com", alias: "a\u0007b" },
    { ...dev, address: "https://d.example.com", alias: "   " },
  ]));
  const result = readMachines(storage, local);
  assert.equal(result.length, 5);
  assert.deepEqual(result[0], dev);
  for (const item of result.slice(1)) assert.equal("alias" in item, false);
});

test("alias round-trips trimmed, empty is omitted, and extra fields are not stored", () => {
  const { values, storage } = storageOf();
  const withAlias = { ...dev, alias: "  沪一  ", secret: "token", latency: 12 };
  assert.equal(storeMachines(storage, [withAlias]), true);
  assert.deepEqual(JSON.parse(values.get(MACHINE_KEY)), [{ ...dev, alias: "沪一" }]);
  assert.deepEqual(readMachines(storage, local), [{ ...dev, alias: "沪一" }]);

  assert.deepEqual(normalizeMachine({ ...dev, name: " 新机器 ", address: "https://DEV.example.com:443/", alias: "  " }), { ...dev, name: "新机器" });
  assert.deepEqual(normalizeMachine({ ...dev, alias: " 沪一 ", extra: 1 }), { ...dev, alias: "沪一" });
  assert.deepEqual(normalizeMachine({ ...dev, alias: "太长太长太长" }), dev);
});

test("conflicting old aliases keep every machine readable", () => {
  const { values, storage } = storageOf();
  values.set(MACHINE_KEY, JSON.stringify([
    { ...dev, address: "https://one.example.com", alias: "沪一" },
    { ...dev, address: "https://two.example.com", alias: "沪一" },
  ]));
  const result = readMachines(storage, local);
  assert.equal(result.length, 2);
  assert.equal(result[0].alias, "沪一");
  assert.equal(result[1].alias, "沪一");
});

test("dirty check uses fixed fields and treats a missing alias like an empty one", () => {
  const original = { ...dev };
  assert.equal(machineDirty({ ...original }, original), false);
  assert.equal(machineDirty({ ...original, alias: "" }, original), false);
  assert.equal(machineDirty({ ...original, alias: "沪一" }, original), true);
  assert.equal(machineDirty({ ...original, alias: "沪一" }, { ...original, alias: "沪一" }), false);
  assert.equal(machineDirty({ ...original, alias: "" }, { ...original, alias: "沪一" }), true);
  assert.equal(machineDirty({ ...original, name: "新名字" }, original), true);
  assert.equal(machineDirty({ ...original, mode: "tab" }, original), true);
  assert.equal(machineDirty({ ...original, extra: 1 }, original), false);
});

test("a direct storage write rejects credentials and URL tokens before replacing saved machines", () => {
  const { storage } = storageOf();
  assert.equal(storeMachines(storage, [dev]), true);
  for (const address of ["https://user:pass@dev", "https://dev/?token=secret"]) {
    assert.equal(storeMachines(storage, [{ ...dev, address }]), false);
    assert.deepEqual(readMachines(storage, local), [dev]);
  }
});

test("blocked or corrupt storage never takes down the sidebar", () => {
  const denied = () => { throw Error("storage disabled"); };
  assert.deepEqual(readMachines({ getItem: denied }, local), []);
  assert.deepEqual(readMachines({ getItem: () => "{" }, local), []);
  assert.equal(storeMachines({ setItem: denied }, [dev]), false);
  assert.equal(storeMachines(null, [dev]), false);
});

test("address corrections strip paths only and never echo a login or query", () => {
  assert.equal(suggestedOrigin(" https://DEV.example.com:443/chat "), dev.address);
  assert.equal(suggestedOrigin("host:30141/app/chat"), "http://host:30141");
  assert.equal(suggestedOrigin("[::1]:30141/chat"), "http://[::1]:30141");
  for (const value of ["", "http://", "http://user:pass@host/chat", "https://dev/chat?token=test",
    "https://dev/#token", "file:///tmp", "ftp://dev/path", "host:99999/chat", "//host/path"]) {
    assert.equal(suggestedOrigin(value), null, value);
  }
});

test("sort previews are reversible, preserve all fields, and persist only the remote order", () => {
  const { storage } = storageOf();
  const second = { ...dev, name: "二号", address: "https://two.example.com", mode: "tab", alias: "二" };
  const third = { ...dev, name: "三号", address: "https://three.example.com" };
  const original = [dev, second, third];
  storeMachines(storage, original);
  const preview = moveMachine(original, 2, 0);
  assert.deepEqual(preview, [third, dev, second]);
  assert.deepEqual(readMachines(storage, local), original);
  assert.equal(sameMachines(preview, original), false);
  assert.equal(sameMachines(moveMachine(preview, 0, 2), original), true);
  assert.equal(moveMachine(preview, 0, -1), preview);
  assert.equal(moveMachine(preview, 2, 3), preview);
  assert.equal(storeMachines(storage, preview), true);
  assert.deepEqual(readMachines(storage, local), preview);
  assert.equal(sameMachines(preview, [{ ...third, name: "改名" }, dev, second]), false);
  assert.equal(sameMachines(preview, [third, dev]), false);
});

test("remote machine settings and selection follow the browser across projects", async () => {
  const nav = await jiti.import("../../../packages/component-sdk/src/settings-navigation.ts");
  const { storage } = storageOf();
  assert.equal(nav.settingsSectionRequiresProject("component:machines"), false);
  nav.setLastSettingsSection("component:machines", storage);
  assert.equal(nav.getLastSettingsSection(null, storage), "general");
  assert.equal(nav.getLastSettingsSection(null, storage, ["component:machines"]), "component:machines");
  nav.setLastSettingsSelection("component:machines", dev.address, "/one", storage);
  assert.equal(nav.getLastSettingsSelection("component:machines", "/two", storage), dev.address);
  nav.setLastSettingsSelection("component:machines", null, null, storage);
  assert.equal(nav.getLastSettingsSelection("component:machines", "/two", storage), null);
});

test("only forwarded machine origins in the desktop shell get a separate window", () => {
  const shell = { location: { origin: local }, openPiTunnel() {} };
  for (const address of ["http://localhost:30142", "https://127.0.0.2", "http://[::1]:9000"]) {
    assert.equal(desktopTunnel(address, shell), shell.openPiTunnel);
    assert.equal(desktopTunnel(address, { location: shell.location }), undefined);
  }
  for (const address of [null, local, dev.address, "http://127.0.0.1.example", "http://localhost.example",
    "http://localhost:30142/t", "http://u@localhost", "http://localhost?test", "file:///"]) {
    assert.equal(desktopTunnel(address, shell), undefined);
  }
});

test("desktop tunnels default to embedding with a manual window action, and remember explicit choices", () => {
  const calls = [];
  const shell = { location: { origin: local }, openPiTunnel: address => calls.push(address) };
  const browser = { location: shell.location };
  const machine = { ...dev, address: "http://localhost:30142" };
  const { storage } = storageOf();
  for (const mode of ["embed", "desktopWindow", "tab"]) {
    assert.equal(storeMachines(storage, [{ ...machine, mode }]), true);
    const [saved] = readMachines(storage, local);
    assert.equal(saved.mode, mode);
    const opening = machineOpening(saved, shell);
    assert.equal(opening.mode, mode);
    assert.equal(machineOpening(saved, browser).mode, mode === "tab" ? "tab" : "embed");
    assert.equal(machineOpening(saved, browser).openWindow, undefined);
    if (mode === "embed") {
      assert.equal(calls.length, 0);
      opening.openWindow();
      assert.deepEqual(calls, [machine.address]);
    }
  }
  assert.equal(blankMachine.mode, "embed");
});

test("a window preference cannot open a native window for a LAN address or the main page", () => {
  const shell = { location: { origin: local }, openPiTunnel: () => assert.fail() };
  for (const address of [local, "http://192.168.0.2:30142", "http://localhost.example"]) {
    const opening = machineOpening({ ...dev, address, mode: "desktopWindow" }, shell);
    assert.equal(opening.mode, "embed");
    assert.equal(opening.openWindow, undefined);
  }
});

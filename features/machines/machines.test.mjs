import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { blankMachine, MACHINE_KEY, machineDirty, machineError, machineOrigin, normalizeMachine, readMachines, storeMachines } = await jiti.import("./machines.ts");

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

test("only an origin can become a shortcut", () => {
  for (const url of ["", "dev:30141", "javascript:alert(1)", "data:text/html,test", "file:///test",
    "//dev", "https://user:password@dev", "https://@dev", "https://dev:70000",
    "http://dev/?token=test", "https://dev#token", "https://dev/login", "https://dev\\test"]) {
    assert.equal(machineOrigin(url), null, url);
  }
});

test("reject blank names, self, and duplicates after URL normalization", () => {
  assert.equal(machineError({ ...dev, name: "  " }, [], local), "missingName");
  assert.equal(machineError({ ...dev, address: local + "/" }, [], local), "duplicate");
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

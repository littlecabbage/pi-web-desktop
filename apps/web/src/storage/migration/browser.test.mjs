import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true, jsx: { runtime: "automatic" } });
const { exportMigration, importMigration, MAX_TRANSFER_BYTES } = await jiti.import("./transfer.ts");
const { DRAFT_PREFIX, HOME_KEY, STORAGE_PREFIX, readHome, scopedStorage, migrateDrafts } = await jiti.import("./storage.ts");
const { NIGHTLY_STORAGE_PREFIX: nightly, NIGHTLY_BROWSER_FORMAT } = await jiti.import("./legacy.ts");
const { MACHINE_KEY, MAX_MACHINES, migrateMachines } = await jiti.import("@pi-web-desktop/component-sdk/stored-machines");
const { TITLE_KEY, readTitleChoice } = await jiti.import("@pi-web-desktop/component-sdk/title-choice");
const { storedModel } = await jiti.import("@pi-web-desktop/component-sdk/stored-model");
const { parsePreference, readPreference, savePreference } = storedModel(mode => "pi-web:prompt-optimization:v1:" + mode);
const machine = { address: "https://example.test", name: "Lab", mode: "tab", icon: "server" };
const model = { provider: "example", id: "small" };
const draft = (text, at = 1) => JSON.stringify({ text, at });
const session = DRAFT_PREFIX + "s1";
const parked = DRAFT_PREFIX + "parked-new:/work";
const result = (added, skippedDrafts = 0, skippedMachines = 0) => ({ added, skippedDrafts, skippedMachines });
const remote = (n) => ({ ...machine, address: `https://lab${n}.test` });
const file = (data) => JSON.stringify({
  format: "pi-web-desktop/browser", version: 1, id: "a".repeat(32), drafts: [], machines: [], title: null, home: false, ...data,
});

class Store extends Map {
  get length() { return this.size; }
  key(n) { return [...this.keys()][n] ?? null; }
  getItem(key) { return this.get(key) ?? null; }
  setItem(key, value) { this.set(key, value); }
  removeItem(key) { this.delete(key); }
}

function browser() {
  return { local: new Store(), tab: new Store(), origin: "https://target.test", pathname: "/" };
}

function source() {
  const data = browser();
  data.origin = "https://source.test";
  data.local.set("pi-web:draft:s1", draft("legacy"));
  data.local.set("pi-web:draft:parked-new:/work", draft("parked", 2));
  data.local.set("pi-web:machines:v1", JSON.stringify([machine]));
  data.local.set("pi-web:session-title-model", JSON.stringify(model));
  data.tab.set("pi-web:home", "/");
  return data;
}

test("same-origin import copies only permitted data once and never deletes or rewrites legacy values", () => {
  const { local, tab, origin } = source();
  local.set(session, draft("edited"));
  local.set("pi-web:draft:corrupt", "{");
  local.set("pi-web:sidebar-list-mode", "recent");
  local.set("pi-web:login", "ignored");
  const before = [...local];
  const scoped = scopedStorage(local);
  assert.equal(scoped.getItem("pi-web:sidebar-list-mode"), "recent");
  assert.equal(scoped.getItem("pi-web:login"), null);
  scoped.removeItem("pi-web:login");
  scoped.setItem("pi-web:workspace", "isolated");
  assert.equal(local.get("pi-web-desktop:workspace"), "isolated");
  assert.equal(local.has("pi-web:workspace"), false);
  migrateDrafts(local);
  assert.equal(local.get(session), draft("edited"));
  assert.equal(local.get(parked), draft("parked", 2));
  assert.equal(local.has(DRAFT_PREFIX + "corrupt"), false);
  assert.deepEqual(JSON.parse(migrateMachines(local, origin)), [machine]);
  assert.deepEqual(JSON.parse(readTitleChoice(local)), model);
  assert.equal(readHome(tab, "/"), true);
  for (const [key, value] of before) assert.equal(local.get(key), value);
  for (const key of [parked, MACHINE_KEY, TITLE_KEY]) local.delete(key);
  tab.delete(HOME_KEY);
  migrateDrafts(local);
  assert.equal(local.has(parked), false);
  assert.equal(migrateMachines(local, origin), null);
  assert.equal(readTitleChoice(local), null);
  assert.equal(readHome(tab, "/"), false);
  assert.equal(tab.get("pi-web:home"), "/");
});

test("nightly choices supersede upstream and a cleared choice stays cleared after upgrade", () => {
  const { local, tab, origin } = source();
  local.set(nightly + "draft:s1", draft("nightly", 0));
  local.set(nightly + "machines:v1", JSON.stringify([remote(1)]));
  local.set(nightly + "session-title-model", "");
  tab.set(nightly + "home", "");
  local.set(nightly + "sidebar-list-mode", "recent");
  local.set(nightly + "login", "ignored");
  local.set("pi-web:sidebar-list-mode", "projects");
  const before = [...local];
  migrateDrafts(local);
  assert.equal(local.get(session), draft("nightly", 0));
  assert.equal(local.get(parked), draft("parked", 2));
  assert.deepEqual(JSON.parse(migrateMachines(local, origin)), [remote(1)]);
  assert.equal(readTitleChoice(local), "");
  assert.equal(readHome(tab, "/"), false);
  const scoped = scopedStorage(local);
  assert.equal(scoped.getItem("pi-web:sidebar-list-mode"), "recent");
  assert.equal(scoped.getItem("pi-web:login"), null);
  assert.equal(local.get("pi-web-desktop:sidebar-list-mode"), "recent");
  scoped.removeItem("pi-web:sidebar-list-mode");
  assert.equal(scoped.getItem("pi-web:sidebar-list-mode"), null);
  for (const [key, value] of before) assert.equal(local.get(key), value);
});

test("only nightly quick/deep models migrate; follow chat is final, including a clear before first read", () => {
  const data = browser();
  const { local } = data;
  const storage = scopedStorage(local);
  const key = (mode) => `prompt-optimization:v1:${mode}`;
  const choice = (mode) => ({ provider: "private-rewrite", id: mode });
  const read = (mode) => parsePreference(readPreference(mode, scopedStorage(local)));
  for (const mode of ["quick", "deep", "clarify"]) {
    local.set("pi-web:" + key(mode), JSON.stringify(model));
    local.set(nightly + key(mode), JSON.stringify(choice(mode)));
  }
  for (const mode of ["quick", "deep"]) {
    assert.deepEqual(read(mode), choice(mode));
    assert.deepEqual(JSON.parse(local.get(STORAGE_PREFIX + key(mode))), choice(mode));
  }
  assert.equal(read("clarify"), null);
  assert.doesNotMatch(exportMigration(data), /private-rewrite|prompt-optimization/);
  assert.equal(savePreference("quick", null, storage), true);
  assert.equal(read("quick"), null);
  assert.deepEqual(read("deep"), choice("deep"));
  assert.equal(local.get(nightly + key("quick")), JSON.stringify(choice("quick")));
  assert.equal(local.get("pi-web:" + key("quick")), JSON.stringify(model));

  const other = new Store();
  other.set(nightly + key("deep"), JSON.stringify(model));
  other.set("pi-web:" + key("quick"), JSON.stringify(model));
  assert.equal(savePreference("deep", null, scopedStorage(other)), true);
  assert.equal(readPreference("deep", scopedStorage(other)), null);
  assert.equal(readPreference("quick", scopedStorage(other)), null, "never copy upstream model preferences");
});

test("current rewrite choices win and a damaged or unreadable nightly choice never changes provider silently", () => {
  const suffix = "prompt-optimization:v1:quick";
  const current = STORAGE_PREFIX + suffix;
  const old = nightly + suffix;
  const read = (local) => parsePreference(readPreference("quick", scopedStorage(local)));
  const local = new Store([[current, JSON.stringify(model)], [old, JSON.stringify({ ...model, id: "old" })]]);
  assert.deepEqual(read(local), model);
  local.delete(current);
  assert.equal(read(local), null);
  for (const value of ["{", "null", "[]", JSON.stringify({ ...model, extra: "ignored" }),
    JSON.stringify({ ...model, provider: " " }), JSON.stringify({ ...model, id: "bad\nmodel" }),
    JSON.stringify({ ...model, provider: "p".repeat(257) }), JSON.stringify({ ...model, id: "x".repeat(513) })]) {
    const corrupt = new Store([[old, value]]);
    assert.equal(read(corrupt), "invalid");
    assert.equal(corrupt.has(current), false);
    assert.equal(corrupt.get(old), value);
    assert.equal(savePreference("quick", null, scopedStorage(corrupt)), true);
    assert.equal(read(corrupt), null);
  }
  const blocked = new Store([[old, JSON.stringify(model)]]);
  blocked.setItem = () => { throw new Error("quota"); };
  assert.equal(read(blocked), "invalid");
  delete blocked.setItem;
  assert.deepEqual(read(blocked), model);
});

test("nightly completion markers block upstream replay but not surviving nightly data", () => {
  const { local, tab, origin } = source();
  for (const key of ["drafts:v1", "machines:v1", "session-title-model", "sidebar-tab"]) local.set(nightly + "migrated:" + key, "1");
  local.set("pi-web:sidebar-tab", "files");
  local.set(nightly + "draft:s1", draft("kept"));
  tab.set(nightly + "migrated:home", "1");
  migrateDrafts(local);
  assert.equal(local.get(session), draft("kept"));
  assert.equal(local.has(parked), false);
  assert.equal(migrateMachines(local, origin), null);
  assert.equal(readTitleChoice(local), null);
  assert.equal(readHome(tab, "/"), false);
  assert.equal(scopedStorage(local).getItem("pi-web:sidebar-tab"), null);
  local.delete(session);
  migrateDrafts(local);
  assert.equal(local.has(session), false);
});

test("same-origin full drafts refill in stages without replaying conflicts, deletions or new legacy keys", () => {
  const { local } = source();
  local.set(nightly + "draft:recent", draft("nightly"));
  for (let i = 0; i < 50; i++) local.set(DRAFT_PREFIX + `s${i}`, draft("current", 0));
  migrateDrafts(local);
  assert.equal(local.get(session), draft("current", 0));
  assert.equal(local.has(parked), false);
  const recent = DRAFT_PREFIX + "recent";
  local.delete(session); // Even a conflict behind a skipped item must have been retired.
  local.set("pi-web:draft:later", draft("new in old app", 99));
  migrateDrafts(local);
  assert.equal(local.get(recent), draft("nightly"));
  assert.equal(local.has(parked), false);
  local.delete(recent);
  migrateDrafts(local);
  assert.equal(local.get(parked), draft("parked", 2));
  local.delete(parked);
  migrateDrafts(local);
  for (const key of [recent, session, parked, DRAFT_PREFIX + "later"]) assert.equal(local.has(key), false);
  assert.equal(local.get("pi-web:draft:s1"), draft("legacy"));
  assert.equal(local.get(nightly + "draft:recent"), draft("nightly"));
});

test("a refused progress checkpoint never leaves a replayable copy, or rolls back a concurrent edit", () => {
  for (const edited of [false, true]) {
    const { local } = source();
    local.setItem = (key, value) => {
      if (key === STORAGE_PREFIX + "migrated:drafts:v1" && local.has(parked)) {
        if (edited) local.set(parked, draft("local edit"));
        throw new Error("checkpoint failed");
      }
      local.set(key, value);
    };
    assert.throws(() => migrateDrafts(local), /checkpoint failed/);
    assert.equal(local.get(parked), edited ? draft("local edit") : undefined);
    assert.equal(local.get("pi-web:draft:parked-new:/work"), draft("parked", 2));
    delete local.setItem;
    migrateDrafts(local);
    assert.equal(local.get(parked), edited ? draft("local edit") : draft("parked", 2));
    assert.equal(local.get(session), draft("legacy"));
  }
});

test("a failed same-origin copy retries only unfinished drafts, even after source order changes", () => {
  const { local } = source();
  local.set("pi-web:draft:last", draft("conflict", 0));
  local.set(DRAFT_PREFIX + "last", draft("local"));
  local.setItem = (key, value) => {
    if (key === session) throw new Error("quota");
    local.set(key, value);
  };
  assert.throws(() => migrateDrafts(local), /quota/);
  assert.equal(local.get(parked), draft("parked", 2));
  local.delete(parked);
  local.delete(DRAFT_PREFIX + "last");
  local.set("pi-web:draft:s1", draft("still pending", 5));
  delete local.setItem;
  migrateDrafts(local);
  assert.equal(local.get(session), draft("still pending", 5));
  assert.equal(local.has(parked), false);
  assert.equal(local.has(DRAFT_PREFIX + "last"), false);
  local.delete(session);
  migrateDrafts(local);
  assert.equal(local.has(session), false);
});

test("cross-origin JSON contains only text, clean machine fields, title selection and Home, not login state", () => {
  const data = source();
  data.local.set("pi-web:password", "not-for-transfer");
  data.local.set(STORAGE_PREFIX + "session", "not-for-transfer");
  data.local.set(STORAGE_PREFIX + "tool-preset-by-project", JSON.stringify({ "/not-for-transfer": "none" }));
  data.tab.set("pi-web:tab-open-session", "not-for-transfer");
  data.local.set("pi-web:draft:s1", JSON.stringify({ text: "draft", at: 2, images: ["not-for-transfer"] }));
  data.local.set("pi-web:machines:v1", JSON.stringify([
    { ...machine, password: "not-for-transfer" }, { ...machine, address: "https://user:pass@other.test" },
    { ...machine, address: "https://other.test/login?token=not-for-transfer" },
  ]));
  const text = exportMigration(data);
  assert.equal(JSON.parse(text).format, "pi-web-desktop/browser");
  assert.doesNotMatch(text, /not-for-transfer|user:pass|password|images|tool-preset/);
  const target = browser();
  target.pathname = "/other";
  assert.deepEqual(importMigration(text, target), result(5));
  assert.deepEqual(JSON.parse(target.local.get(MACHINE_KEY)), [machine]);
  assert.deepEqual(JSON.parse(target.local.get(TITLE_KEY)), model);
  assert.equal(target.local.get(session), draft("draft", 2));
  assert.equal(target.tab.get(HOME_KEY), "/other");
  target.local.delete(session);
  target.local.set(TITLE_KEY, "");
  assert.deepEqual(importMigration(text, target), result(0));
  assert.equal(target.local.has(session), false);
  assert.equal(target.local.get(TITLE_KEY), "");
});

test("existing choices, dismissed Home and all 50 destination drafts win even against a newer timestamp", () => {
  const target = browser();
  for (let i = 0; i < 50; i++) target.local.set(DRAFT_PREFIX + `s${i}`, draft("local", 0));
  target.local.set(TITLE_KEY, "");
  target.local.set(MACHINE_KEY, JSON.stringify([machine]));
  target.tab.set(HOME_KEY, "");
  const saved = [...target.local];
  const text = exportMigration(source());
  assert.deepEqual(importMigration(text, target), result(0, 1));
  for (const [key, value] of saved) assert.equal(target.local.get(key), value);
  assert.equal(target.tab.get(HOME_KEY), "");
  assert.equal(target.local.has(parked), false);

  // A conflict after the first full slot is final, even if that local item is later cleared.
  for (const key of [session, TITLE_KEY, MACHINE_KEY]) target.local.delete(key);
  target.tab.delete(HOME_KEY);
  assert.deepEqual(importMigration(text, target), result(1));
  assert.equal(target.local.get(parked), draft("parked", 2));
  assert.equal(target.local.has(session), false);
  assert.equal(target.local.has(TITLE_KEY), false);
  assert.equal(target.local.has(MACHINE_KEY), false);
  assert.equal(target.tab.has(HOME_KEY), false);
});

test("v1 files append each new origin in order, keeping local machine details and excluding self", () => {
  const target = browser();
  const saved = { ...machine, address: "https://EXAMPLE.test:443/", name: "Local", mode: "embed", alias: "L" };
  target.local.set(MACHINE_KEY, JSON.stringify([saved, remote(0)]));
  const text = file({ machines: [remote(2), machine, { ...machine, address: target.origin }, remote(1)] });
  assert.deepEqual(importMigration(text, target), result(2));
  assert.deepEqual(JSON.parse(target.local.get(MACHINE_KEY)), [saved, remote(0), remote(2), remote(1)]);
  assert.deepEqual(importMigration(text, target), result(0));

  const empty = browser();
  empty.local.set(MACHINE_KEY, "[]");
  assert.deepEqual(importMigration(text, empty), result(3));
  assert.deepEqual(JSON.parse(empty.local.get(MACHINE_KEY)), [remote(2), machine, remote(1)]);
});

test("same-origin choices are copied first and old completion receipts still prevent replay", () => {
  const target = browser();
  const saved = { ...machine, name: "Local" };
  target.local.set("pi-web:machines:v1", JSON.stringify([saved]));
  target.local.set("pi-web:draft:s1", draft("local"));
  const text = file({ drafts: [{ key: "s1", text: "other", at: 2 }], machines: [machine, remote(1)] });
  assert.deepEqual(importMigration(text, target), result(1));
  assert.equal(target.local.get(session), draft("local"));
  assert.deepEqual(JSON.parse(target.local.get(MACHINE_KEY)), [saved, remote(1)]);
  assert.equal(target.local.get("pi-web:machines:v1"), JSON.stringify([saved]));

  const previous = browser();
  previous.local.set(nightly + `imported:${JSON.parse(text).id}`, "1");
  assert.deepEqual(importMigration(text, previous), result(0));
  assert.equal(previous.local.size, 1);
});

test("previous JSON exports and partial receipts resume without modifying the old receipt", () => {
  const target = browser();
  const text = file({ format: NIGHTLY_BROWSER_FORMAT, drafts: [
    { key: "sent", at: 2, text: "cleared" }, { key: "s1", at: 1, text: "pending" },
  ], machines: [machine], title: model, home: true });
  const suffix = "imported:" + JSON.parse(text).id;
  const previous = JSON.stringify({ drafts: [1], machines: [] });
  target.local.set(nightly + suffix, previous);
  assert.deepEqual(importMigration(text, target), result(1));
  assert.equal(target.local.get(session), draft("pending"));
  assert.equal(target.local.has(DRAFT_PREFIX + "sent"), false);
  assert.equal(target.local.get(nightly + suffix), previous);
  assert.equal(target.local.get(STORAGE_PREFIX + suffix), "1");
  target.local.delete(session);
  assert.deepEqual(importMigration(text, target), result(0));
  assert.equal(target.local.has(session), false);

  const fresh = browser();
  fresh.tab.set(nightly + "home", "");
  fresh.local.set(nightly + "session-title-model", "");
  assert.deepEqual(importMigration(text, fresh), result(3));
  assert.equal(fresh.tab.get(HOME_KEY), "");
  assert.equal(fresh.local.get(TITLE_KEY), "");
});

test("full stores retry only the remaining drafts and machines as space opens up", () => {
  const target = browser();
  for (let i = 0; i < 50; i++) target.local.set(DRAFT_PREFIX + `local${i}`, draft("local"));
  const saved = Array.from({ length: MAX_MACHINES }, (_, i) => remote(i));
  target.local.set(MACHINE_KEY, JSON.stringify(saved));
  const text = file({
    drafts: [{ key: "a", text: "first", at: 2 }, { key: "b", text: "second", at: 1 }],
    machines: [machine, remote(0), remote(MAX_MACHINES), { ...machine, address: target.origin }],
  });
  assert.deepEqual(importMigration(text, target), result(0, 2, 2));
  assert.deepEqual(importMigration(text, target), result(0, 2, 2));
  assert.equal(target.local.get(MACHINE_KEY), JSON.stringify(saved));
  assert.equal(target.local.has(DRAFT_PREFIX + "a"), false);

  target.local.delete(DRAFT_PREFIX + "local0");
  target.local.set(MACHINE_KEY, JSON.stringify(saved.slice(1)));
  assert.deepEqual(importMigration(text, target), result(2, 1, 1));
  assert.equal(target.local.get(DRAFT_PREFIX + "a"), draft("first", 2));
  assert.equal(target.local.has(DRAFT_PREFIX + "b"), false);
  assert.deepEqual(JSON.parse(target.local.get(MACHINE_KEY)), [...saved.slice(1), machine]);

  target.local.delete(DRAFT_PREFIX + "a");
  target.local.set(MACHINE_KEY, JSON.stringify(saved.slice(1)));
  assert.deepEqual(importMigration(text, target), result(2));
  assert.equal(target.local.has(DRAFT_PREFIX + "a"), false);
  assert.equal(target.local.get(DRAFT_PREFIX + "b"), draft("second"));
  assert.deepEqual(JSON.parse(target.local.get(MACHINE_KEY)), [...saved.slice(1), remote(MAX_MACHINES)]);
  target.local.delete(DRAFT_PREFIX + "b");
  assert.deepEqual(importMigration(text, target), result(0));
  assert.equal(target.local.has(DRAFT_PREFIX + "b"), false);
});

test("a concurrent machine edit wins and a retry merges against the new list", () => {
  const target = browser();
  const key = MACHINE_KEY;
  const text = file({ machines: [machine] });
  target.local.set(key, JSON.stringify([remote(0)]));
  target.local.getItem = (name) => {
    const value = target.local.get(name) ?? null;
    if (name === key) {
      target.local.set(key, JSON.stringify([remote(1)]));
      delete target.local.getItem;
    }
    return value;
  };
  assert.throws(() => importMigration(text, target), /changed/);
  assert.deepEqual(JSON.parse(target.local.get(key)), [remote(1)]);
  assert.deepEqual(importMigration(text, target), result(1));
  assert.deepEqual(JSON.parse(target.local.get(key)), [remote(1), machine]);
});

test("a damaged or oversized local machine list is never replaced with the incoming list", () => {
  const target = browser();
  const text = file({ machines: [machine] });
  const key = MACHINE_KEY;
  target.local.set(key, "{");
  assert.throws(() => importMigration(text, target));
  assert.equal(target.local.get(key), "{");

  // The saved list fits on its own, but adding one more record would make it unreadable on export.
  const large = JSON.stringify([{ ...remote(0), extra: "x".repeat(256 * 1024 - 128) }]);
  assert.ok(large.length < 256 * 1024);
  for (const saved of [large, JSON.stringify(Array.from({ length: MAX_MACHINES + 1 }, (_, i) => remote(i)))]) {
    target.local.set(key, saved);
    assert.deepEqual(importMigration(text, target), result(0, 0, 1));
    assert.equal(target.local.get(key), saved);
  }
  target.local.set(key, JSON.stringify([remote(0)]));
  assert.deepEqual(importMigration(text, target), result(1));
  assert.deepEqual(JSON.parse(target.local.get(key)), [remote(0), machine]);
});

test("rejects corrupt, excessive or unexpected data before writing anything", () => {
  const data = JSON.parse(exportMigration(source()));
  const invalid = [
    { version: 2 }, { format: "other" }, { home: "https://other.test" }, { auth: "unsupported" },
    { title: { ...model, apiKey: "unsupported" } }, { machines: [{ ...machine, token: "x" }] },
    { machines: [{ ...machine, address: "https://user:pass@other.test" }] },
    { machines: [{ ...machine, address: "https://other.test/?login=secret" }] },
    { machines: [machine, machine] }, { machines: [{ ...machine, mode: "other" }] },
    { machines: Array.from({ length: MAX_MACHINES + 1 }, (_, i) => remote(i)) },
    { drafts: [data.drafts[0], data.drafts[0]] }, { drafts: [{ key: "new:invalid", text: "x", at: 1 }] },
    { drafts: [{ key: "s", text: "x".repeat(20001), at: 1 }] }, { drafts: Array(51).fill(data.drafts[0]) },
  ];
  const target = browser();
  for (const text of ["{", " ".repeat(MAX_TRANSFER_BYTES + 1), ...invalid.map((patch) => JSON.stringify({ ...data, ...patch }))]) {
    assert.throws(() => importMigration(text, target));
    assert.equal(target.local.size + target.tab.size, 0);
  }
});

test("partial import retries only missing entries and records success only once", () => {
  const target = browser();
  const text = exportMigration(source());
  const write = target.local.setItem.bind(target.local);
  target.local.setItem = (key, value) => {
    if (key === MACHINE_KEY) throw new Error("quota");
    write(key, value);
  };
  assert.throws(() => importMigration(text, target), /quota/);
  assert.equal(target.local.get(session), draft("legacy"));
  target.local.set(session, draft("changed during retry"));
  target.local.setItem = write;
  assert.deepEqual(importMigration(text, target), result(3));
  assert.equal(target.local.get(session), draft("changed during retry"));
  assert.deepEqual(importMigration(text, target), result(0));
});

test("a write error midway through drafts does not replay the draft sent before retry", () => {
  const target = browser();
  const text = exportMigration(source());
  target.local.setItem = (key, value) => {
    if (key === session) throw new Error("quota");
    target.local.set(key, value);
  };
  assert.throws(() => importMigration(text, target), /quota/);
  assert.equal(target.local.get(parked), draft("parked", 2));
  target.local.delete(parked);
  delete target.local.setItem;
  assert.deepEqual(importMigration(text, target), result(4));
  assert.equal(target.local.has(parked), false);
  assert.equal(target.local.get(session), draft("legacy"));
});

test("a refused receipt does not leave imported drafts without replay protection", () => {
  const target = browser();
  const text = exportMigration(source());
  target.local.setItem = (key, value) => {
    if (key.startsWith(STORAGE_PREFIX + "imported:")) throw new Error("quota");
    target.local.set(key, value);
  };
  assert.throws(() => importMigration(text, target), /quota/);
  assert.equal(target.local.has(session), false);
  delete target.local.setItem;
  assert.deepEqual(importMigration(text, target), result(5));
});

test("quota failures do not mark the local legacy copy as completed", () => {
  const { local } = source();
  local.setItem = () => { throw new Error("quota"); };
  assert.throws(() => migrateDrafts(local), /quota/);
  assert.throws(() => readTitleChoice(local), /quota/);
  delete local.setItem;
  migrateDrafts(local);
  assert.equal(local.get(session), draft("legacy"));
  assert.deepEqual(JSON.parse(readTitleChoice(local)), model);
});

test("all six locales include the migration actions, feedback and retry hint", async () => {
  const { importStatus, migrationLabels } = await jiti.import("./labels.ts");
  assert.deepEqual(Object.keys(migrationLabels).sort(), ["ar", "en", "ko", "ru", "zh-CN", "zh-TW"]);
  for (const labels of Object.values(migrationLabels)) {
    assert.deepEqual(Object.keys(labels), Object.keys(migrationLabels.en));
    assert.ok(Object.values(labels).every((label) => label.trim()));
    assert.match(labels.retry, /JSON/);
    const partial = importStatus(labels, result(2, 3, 4));
    for (const value of [2, 3, 4, 50, MAX_MACHINES]) assert.ok(partial.includes(String(value)));
    assert.doesNotMatch(partial, /\{\w+\}/);
    assert.ok(partial.includes(labels.retry) && partial.includes(labels.reload));
    const full = importStatus(labels, result(0, 3));
    assert.ok(full.includes(labels.retry) && !full.includes(labels.reload));
    assert.ok(!importStatus(labels, result(2)).includes(labels.retry));
    assert.equal(importStatus(labels, result(0)), labels.unchanged);
  }
});

test("settings section server-renders without reading browser storage", async () => {
  const { MigrationSettings } = await jiti.import("../../settings/general/MigrationSettings.tsx");
  const React = await jiti.import("react");
  const { renderToStaticMarkup } = await jiti.import("react-dom/server");
  const { I18nProvider } = await jiti.import("@web/platform/I18nProvider");
  const html = renderToStaticMarkup(React.createElement(I18nProvider, null, React.createElement(MigrationSettings)));
  assert.match(html, /type="file"/);
  assert.match(html, /Export JSON|导出 JSON/);
});

test("disabled machines stay pending until activation without replaying a sent draft", async () => {
  const { resumePendingMachines } = await jiti.import("@pi-web-desktop/component-sdk/pending-machines");
  const target = browser();
  const text = file({ machines: [machine], drafts: [{ key: "s1", text: "immediate", at: 1 }] });
  const receipt = STORAGE_PREFIX + "imported:" + JSON.parse(text).id;
  const deferred = { ...result(1), deferredMachines: 1 };
  assert.deepEqual(importMigration(text, target, false), deferred);
  assert.equal(target.local.get(session), draft("immediate"));
  assert.equal(target.local.has(MACHINE_KEY), false);
  assert.notEqual(target.local.get(receipt), "1");
  target.local.delete(session);
  assert.deepEqual(importMigration(text, target, false), { ...deferred, added: 0 });
  assert.equal(resumePendingMachines(target.local, target.origin), 1);
  assert.deepEqual(JSON.parse(target.local.get(MACHINE_KEY)), [machine]);
  assert.equal(target.local.get(receipt), "1");
  assert.equal(resumePendingMachines(target.local, target.origin), 0);
  assert.deepEqual(importMigration(text, target), result(0));
  assert.equal(target.local.has(session), false);
});

test("only remaining machine records resume after capacity becomes available", async () => {
  const { resumePendingMachines } = await jiti.import("@pi-web-desktop/component-sdk/pending-machines");
  const target = browser();
  const existing = Array.from({ length: MAX_MACHINES - 1 }, (_, index) => remote(index));
  target.local.set(MACHINE_KEY, JSON.stringify(existing));
  const text = file({ machines: [remote(0), machine, remote(111)] });
  importMigration(text, target, false);
  assert.equal(resumePendingMachines(target.local, target.origin), 1);
  assert.deepEqual(JSON.parse(target.local.get(MACHINE_KEY)), [...existing, machine]);
  target.local.set(MACHINE_KEY, JSON.stringify(existing));
  assert.equal(resumePendingMachines(target.local, target.origin), 1);
  assert.deepEqual(JSON.parse(target.local.get(MACHINE_KEY)), [...existing, remote(111)]);
  assert.deepEqual(importMigration(text, target), result(0));
});

test("pending imports still reject credentials before writing a draft", () => {
  const target = browser();
  const text = file({ machines: [{ ...machine, address: "https://user:secret@example.test" }],
    drafts: [{ key: "s1", text: "untrusted", at: 1 }] });
  assert.throws(() => importMigration(text, target, false));
  assert.equal(target.local.size, 0);
});

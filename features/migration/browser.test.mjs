import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true, jsx: { runtime: "automatic" } });
const { exportMigration, importMigration, MAX_TRANSFER_BYTES } = await jiti.import("./transfer.ts");
const { readHome, scopedStorage, migrateDrafts } = await jiti.import("./storage.ts");
const { migrateMachines, readTitleChoice } = await jiti.import("./choices.ts");
const machine = { address: "https://example.test", name: "Lab", mode: "tab", icon: "server" };
const model = { provider: "example", id: "small" };
const draft = (text, at = 1) => JSON.stringify({ text, at });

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
  local.set("pi-wb:draft:s1", draft("edited"));
  local.set("pi-web:draft:corrupt", "{");
  local.set("pi-web:sidebar-list-mode", "recent");
  local.set("pi-web:login", "ignored");
  const before = [...local];
  const scoped = scopedStorage(local);
  assert.equal(scoped.getItem("pi-web:sidebar-list-mode"), "recent");
  assert.equal(scoped.getItem("pi-web:login"), null);
  scoped.removeItem("pi-web:login");
  scoped.setItem("pi-web:workspace", "isolated");
  assert.equal(local.get("pi-wb:workspace"), "isolated");
  assert.equal(local.has("pi-web:workspace"), false);
  migrateDrafts(local);
  assert.equal(local.get("pi-wb:draft:s1"), draft("edited"));
  assert.equal(local.get("pi-wb:draft:parked-new:/work"), draft("parked", 2));
  assert.equal(local.has("pi-wb:draft:corrupt"), false);
  assert.deepEqual(JSON.parse(migrateMachines(local, origin)), [machine]);
  assert.deepEqual(JSON.parse(readTitleChoice(local)), model);
  assert.equal(readHome(tab, "/"), true);
  for (const [key, value] of before) assert.equal(local.get(key), value);
  for (const key of ["pi-wb:draft:parked-new:/work", "pi-wb:machines:v1", "pi-wb:session-title-model"]) local.delete(key);
  tab.delete("pi-wb:home");
  migrateDrafts(local);
  assert.equal(local.has("pi-wb:draft:parked-new:/work"), false);
  assert.equal(migrateMachines(local, origin), null);
  assert.equal(readTitleChoice(local), null);
  assert.equal(readHome(tab, "/"), false);
  assert.equal(tab.get("pi-web:home"), "/");
});

test("cross-origin JSON contains only text, clean machine fields, title selection and Home, not login state", () => {
  const data = source();
  data.local.set("pi-web:password", "not-for-transfer");
  data.local.set("pi-wb:session", "not-for-transfer");
  data.tab.set("pi-web:tab-open-session", "not-for-transfer");
  data.local.set("pi-web:draft:s1", JSON.stringify({ text: "draft", at: 2, images: ["not-for-transfer"] }));
  data.local.set("pi-web:machines:v1", JSON.stringify([
    { ...machine, password: "not-for-transfer" }, { ...machine, address: "https://user:pass@other.test" },
    { ...machine, address: "https://other.test/login?token=not-for-transfer" },
  ]));
  const text = exportMigration(data);
  assert.doesNotMatch(text, /not-for-transfer|user:pass|password|images/);
  const target = browser();
  target.pathname = "/other";
  assert.equal(importMigration(text, target), 5);
  assert.deepEqual(JSON.parse(target.local.get("pi-wb:machines:v1")), [machine]);
  assert.deepEqual(JSON.parse(target.local.get("pi-wb:session-title-model")), model);
  assert.equal(target.local.get("pi-wb:draft:s1"), draft("draft", 2));
  assert.equal(target.tab.get("pi-wb:home"), "/other");
  target.local.delete("pi-wb:draft:s1");
  target.local.set("pi-wb:session-title-model", "");
  assert.equal(importMigration(text, target), 0);
  assert.equal(target.local.has("pi-wb:draft:s1"), false);
  assert.equal(target.local.get("pi-wb:session-title-model"), "");
});

test("existing choices, dismissed Home and all 50 destination drafts win even against a newer timestamp", () => {
  const target = browser();
  for (let i = 0; i < 50; i++) target.local.set(`pi-wb:draft:s${i}`, draft("local", 0));
  target.local.set("pi-wb:session-title-model", "");
  target.local.set("pi-wb:machines:v1", "[]");
  target.tab.set("pi-wb:home", "");
  const saved = [...target.local];
  assert.equal(importMigration(exportMigration(source()), target), 0);
  for (const [key, value] of saved) assert.equal(target.local.get(key), value);
  assert.equal(target.tab.get("pi-wb:home"), "");
  assert.equal(target.local.has("pi-wb:draft:parked-new:/work"), false);
});

test("rejects corrupt, excessive or unexpected data before writing anything", () => {
  const data = JSON.parse(exportMigration(source()));
  const invalid = [
    { version: 2 }, { format: "other" }, { home: "https://other.test" }, { auth: "unsupported" },
    { title: { ...model, apiKey: "unsupported" } }, { machines: [{ ...machine, token: "x" }] },
    { machines: [{ ...machine, address: "https://user:pass@other.test" }] },
    { machines: [{ ...machine, address: "https://other.test/?login=secret" }] },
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
    if (key === "pi-wb:machines:v1") throw new Error("quota");
    write(key, value);
  };
  assert.throws(() => importMigration(text, target), /quota/);
  assert.equal(target.local.get("pi-wb:draft:s1"), draft("legacy"));
  target.local.set("pi-wb:draft:s1", draft("changed during retry"));
  target.local.setItem = write;
  assert.equal(importMigration(text, target), 3);
  assert.equal(target.local.get("pi-wb:draft:s1"), draft("changed during retry"));
  assert.equal(importMigration(text, target), 0);
});

test("quota failures do not mark the local legacy copy as completed", () => {
  const { local } = source();
  local.setItem = () => { throw new Error("quota"); };
  assert.throws(() => migrateDrafts(local), /quota/);
  assert.throws(() => readTitleChoice(local), /quota/);
  delete local.setItem;
  migrateDrafts(local);
  assert.equal(local.get("pi-wb:draft:s1"), draft("legacy"));
  assert.deepEqual(JSON.parse(readTitleChoice(local)), model);
});

test("all six locales include the migration actions, feedback and retry hint", async () => {
  const { migrationLabels } = await jiti.import("./labels.ts");
  assert.deepEqual(Object.keys(migrationLabels).sort(), ["ar", "en", "ko", "ru", "zh-CN", "zh-TW"]);
  for (const labels of Object.values(migrationLabels)) {
    assert.deepEqual(Object.keys(labels), Object.keys(migrationLabels.en));
    assert.ok(Object.values(labels).every((label) => label.trim()));
    assert.match(labels.success, /\{count\}/);
  }
});

test("settings section server-renders without reading browser storage", async () => {
  const { MigrationSettings } = await jiti.import("./MigrationSettings.tsx");
  const React = await jiti.import("react");
  const { renderToStaticMarkup } = await jiti.import("react-dom/server");
  const { I18nProvider } = await jiti.import("@/hooks/useI18n");
  const html = renderToStaticMarkup(React.createElement(I18nProvider, null, React.createElement(MigrationSettings)));
  assert.match(html, /type="file"/);
  assert.match(html, /Export JSON|导出 JSON/);
});

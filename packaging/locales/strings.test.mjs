import assert from "node:assert/strict";
import { test } from "node:test";

import { checkTables, parseStrings, readLauncherSources, readTables, usedKeys } from "./strings.mjs";

test("every table holds exactly the keys the launchers use, with English's %@", () => {
  assert.deepEqual(checkTables(readTables(), usedKeys(readLauncherSources())), []);
});

test("native menus and update notices use the launcher’s own product name", () => {
  for (const [lang, table] of Object.entries(readTables())) {
    for (const key of ["menu.open", "menu.quit", "update.title", "update.upToDate", "update.downloadDetail"]) {
      assert.ok(table[key].includes("{appName}"), lang + ": " + key);
    }
    assert.doesNotMatch(Object.values(table).join("\n"), /Pi Web|Pi WB (Menu|Desktop)/, lang);
  }
});

test("the parser reads escapes the way Foundation does", () => {
  assert.deepEqual(parseStrings('"a" = "say \\"hi\\"\\nnow \\\\ ok";\n\n"b" = "x";\n'), {
    a: 'say "hi"\nnow \\ ok',
    b: "x",
  });
  assert.throws(() => parseStrings("a = b\n"), /line 1/);
});

test("the check names missing, unused and mismatched keys", () => {
  const tables = { en: { a: "%@", b: "x" }, ru: { a: "none" } };
  assert.deepEqual(checkTables(tables, ["a"]).sort(), ["en: unused b", "ru: %@ differs in a"]);
  assert.deepEqual(checkTables({ en: {} }, ["a"]), ["en: missing a"]);
});

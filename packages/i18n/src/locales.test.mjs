import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const jiti = createJiti(root + "package.json", { tsconfigPaths: true, jsx: { runtime: "automatic" } });
const { isLocale, loadLocale, localeOptions } = await jiti.import("./packages/i18n/src/locales.ts");
const { getLocalePlugin, getSupportedLocales } = await jiti.import("./packages/i18n/src/registry.ts");
const { I18nProvider } = await jiti.import("@web/platform/I18nProvider");
const { useI18n } = await jiti.import("@pi-web-desktop/component-sdk/i18n");

test("the menu lists every registered language with its pack's own name", () => {
  assert.deepEqual(localeOptions.map(({ id }) => id), getSupportedLocales());
  for (const { id, label } of localeOptions) assert.equal(label, getLocalePlugin(id).label, id);
});

test("loads the pack of each language", async () => {
  for (const { id } of localeOptions) {
    const pack = await loadLocale(id);
    assert.equal(pack.id, id);
    assert.deepEqual(pack.messages, getLocalePlugin(id).messages, id);
  }
});

test("only a language Pi Web has counts as a saved choice", () => {
  assert.equal(isLocale("zh-TW"), true);
  for (const value of ["fr", "", "constructor", "toString", null, undefined, 1]) assert.equal(isLocale(value), false);
});

// Six packs in the first load were a quarter of its JavaScript. One static import brings them back.
test("the page's own modules import no pack but English", () => {
  const packs = (path) => [...readFileSync(`${root}${path}`, "utf8")
    .matchAll(/^(?:import|export)(?! type)[^;]*? from "[^"]*?(i18n\/registry|messages\/[\w-]+)(?:\.ts)?";/gm)].map((match) => match[1]);
  assert.deepEqual(packs("packages/i18n/src/locales.ts"), ["messages/en"]);
  assert.deepEqual(packs("apps/web/src/platform/I18nProvider.tsx"), ["messages/en"]);
  assert.deepEqual(packs("packages/i18n/src/format.ts"), []);
});

test("a page that waits for its language sends nothing first; any other starts in English", () => {
  const Label = () => useI18n().t("common.language");
  const render = (props) => renderToStaticMarkup(React.createElement(I18nProvider, props, React.createElement(Label)));
  assert.equal(render({}), "Language");
  assert.equal(render({ waitForLocale: true }), "");
});

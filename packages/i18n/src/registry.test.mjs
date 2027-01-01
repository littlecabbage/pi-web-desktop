import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const {
  getLocalePlugin,
  getSupportedLocales,
  resolveBrowserLocale,
} = await jiti.import("./registry.ts");

test("uses the first supported browser language and falls back to English", () => {
  assert.equal(resolveBrowserLocale(["zh-CN", "en-US"]), "zh-CN");
  assert.equal(resolveBrowserLocale(["zh", "en-US"]), "zh-CN");
  assert.equal(resolveBrowserLocale(["zh-Hans", "zh-TW"]), "zh-CN");
  assert.equal(resolveBrowserLocale(["zh-Hans-HK", "en-US"]), "zh-CN");
  assert.equal(resolveBrowserLocale(["zh-SG", "en-US"]), "zh-CN");
  assert.equal(resolveBrowserLocale(["zh-MY", "en-US"]), "zh-CN");
  assert.equal(resolveBrowserLocale(["zh-TW", "en-US"]), "zh-TW");
  assert.equal(resolveBrowserLocale(["ZH-tW", "en-US"]), "zh-TW");
  assert.equal(resolveBrowserLocale(["zh-Hant", "en-US"]), "zh-TW");
  assert.equal(resolveBrowserLocale(["zh-Hant-HK", "en-US"]), "zh-TW");
  assert.equal(resolveBrowserLocale(["zh-HK", "en-US"]), "zh-TW");
  assert.equal(resolveBrowserLocale(["zh-MO", "en-US"]), "zh-TW");
  assert.equal(resolveBrowserLocale(["ko", "en-US"]), "ko");
  assert.equal(resolveBrowserLocale(["ko-KR", "en-US"]), "ko");
  assert.equal(resolveBrowserLocale(["ru", "en-US"]), "ru");
  assert.equal(resolveBrowserLocale(["ru-RU", "en-US"]), "ru");
  assert.equal(resolveBrowserLocale(["ru", "zh-CN"]), "ru");
  assert.equal(resolveBrowserLocale(["be-BY", "ru"]), "ru");
  assert.equal(resolveBrowserLocale(["ar", "en-US"]), "ar");
  assert.equal(resolveBrowserLocale(["ar-SA", "en-US"]), "ar");
  assert.equal(resolveBrowserLocale(["ar-EG", "en-US"]), "ar");
  assert.equal(resolveBrowserLocale(["en-US", "zh-CN"]), "en");
  assert.equal(resolveBrowserLocale(["fr-FR", "zh-CN"]), "zh-CN");
  assert.equal(resolveBrowserLocale(["fr-FR"]), "en");
  assert.equal(resolveBrowserLocale([]), "en");
});

test("returns only registered locales", () => {
  assert.deepEqual(getSupportedLocales(), ["en", "zh-CN", "zh-TW", "ko", "ru", "ar"]);
  assert.equal(getLocalePlugin("en").id, "en");
  assert.equal(getLocalePlugin("zh-TW")?.label, "繁體中文");
  assert.equal(getLocalePlugin("zh-TW")?.messages["common.language"], "語言");
  assert.equal(getLocalePlugin("ko")?.label, "한국어");
  assert.equal(getLocalePlugin("ko")?.messages["common.language"], "언어");
  assert.equal(getLocalePlugin("ru")?.label, "Русский");
  assert.equal(getLocalePlugin("ru")?.messages["common.language"], "Язык");
  assert.equal(getLocalePlugin("ar")?.label, "العربية");
  assert.equal(getLocalePlugin("ar")?.messages["common.settings"], "الإعدادات");
  assert.equal(getLocalePlugin("missing"), undefined);
});

test("every locale identifies the desktop app in updates, onboarding and notification titles", () => {
  for (const locale of getSupportedLocales()) {
    const { messages } = getLocalePlugin(locale);
    for (const key of ["appUpdate.releaseNotes", "workspace.starterProjectHint", "i18n.sessionComplete", "i18n.attentionNeeded"]) {
      assert.ok(messages[key].includes("Pi Web Desktop"), `${locale}.${key}`);
    }
    for (const key of ["settings.about", "about.releaseNotes", "about.issues", "about.upstream"]) {
      assert.ok(messages[key].trim(), `${locale}.${key}`);
    }
    assert.doesNotMatch(Object.values(messages).join("\n"), /Pi Web(?! Desktop)|pi-web/);
    assert.match(messages["mcp.server.webPassword"], /PI_WEB_DESKTOP_PASSWORD.*PI_WEB_PASSWORD/);
    assert.match(messages["mcp.unavailable.operator-disabled"], /PI_WEB_DESKTOP_DISABLE_MCP.*PI_WEB_DISABLE_MCP/);
  }
});

test("built-in locale packages have the complete English key and required placeholder sets", () => {
  const englishMessages = getLocalePlugin("en").messages;
  const englishKeys = Object.keys(englishMessages).sort();
  const placeholders = (message) => [...message.matchAll(/\{([\w.-]+)\}/g)].map((match) => match[1]).sort();

  // No English-only placeholders: a plural takes a `...One` key, as `files.conflictSummaryOne` does.
  for (const locale of getSupportedLocales().filter((id) => id !== "en")) {
    const messages = getLocalePlugin(locale).messages;
    assert.deepEqual(Object.keys(messages).sort(), englishKeys, `${locale} keys must match English`);
    for (const key of englishKeys) {
      assert.deepEqual(placeholders(messages[key]), placeholders(englishMessages[key]), `${locale}.${key} placeholders must match English`);
    }
  }
});

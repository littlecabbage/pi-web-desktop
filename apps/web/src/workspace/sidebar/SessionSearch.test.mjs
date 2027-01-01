import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, {
  jsx: { runtime: "automatic" },
  tsconfigPaths: true,
});
const { sessionSearchCount } = await jiti.import("./SessionSearch.tsx");
const { translateMessage } = await jiti.import("../../../../../packages/i18n/src/format.ts");
const { enMessages } = await jiti.import("../../../../../packages/i18n/src/messages/en.ts");
const { ruLocale } = await jiti.import("../../../../../packages/i18n/src/messages/ru.ts");

const translate = (locale, messages) => (key, params) => translateMessage(locale, key, { en: enMessages, [locale]: messages }, params);

test("the results' count says one conversation in the singular", () => {
  const t = translate("en", enMessages);
  assert.equal(sessionSearchCount(t, 1), "1 matching conversation");
  assert.equal(sessionSearchCount(t, 3), "3 matching conversations");
  const tr = translate("ru", ruLocale.messages);
  assert.equal(sessionSearchCount(tr, 1), "1 подходящий разговор");
  assert.equal(sessionSearchCount(tr, 3), "Подходящих разговоров: 3");
});

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";

// Different jiti paths can load separate module instances on Windows (#1211).
// Tests must share the provider, its SDK context and the draft store with the UI.
const SHARED_STATE_MODULES = [
  [/(?:^|\/)platform\/I18nProvider(?:\.tsx?)?$/, "@web/platform/I18nProvider"],
  [/(?:^|\/)storage\/draft-store(?:\.tsx?)?$/, "@web/storage/draft-store"],
  [/(?:^|\/)component-sdk\/(?:src\/)?i18n(?:\.tsx?)?$/, "@pi-web-desktop/component-sdk/i18n"],
];
const ROOTS = [...(existsSync(new URL("../../../../components", import.meta.url)) ? ["components"] : []), "apps/web/src", "packages", "public"];

test("tests import shared-state modules without their extension, as the components do", () => {
  const offending = [];
  for (const root of ROOTS) {
    const dir = new URL(`../../../../${root}/`, import.meta.url);
    for (const file of readdirSync(dir, { recursive: true })) {
      if (!file.endsWith(".test.mjs")) continue;
      const source = readFileSync(new URL(file, dir), "utf8");
      for (const [, specifier] of source.matchAll(/\b\w*[jJ]iti\.import\(\s*["']([^"']+)["']/g)) {
        const expected = SHARED_STATE_MODULES.find(([pattern]) => pattern.test(specifier))?.[1];
        if (expected && specifier !== expected) offending.push(`${root}/${file}: ${specifier}`);
      }
    }
  }
  assert.deepEqual(offending, []);
});

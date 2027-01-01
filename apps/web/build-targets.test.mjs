import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { ESLint } from "eslint";
import { transformWithOxc } from "vite";
import config from "./vite.config.ts";

const packageJson = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));

test("the client build targets Safari and iOS 16.2, Chrome, Edge and Firefox 111", () => {
  assert.deepEqual(packageJson.browserslist, ["chrome 111", "edge 111", "firefox 111", "safari 16.2", "ios_saf 16.2"]);
});

test("the shared lint rule rejects Safari-incompatible lookbehind in TS and TSX", async () => {
  const eslint = new ESLint();
  for (const filePath of ["packages/contracts/src/session-ui-state.ts", "apps/web/src/workspace/sidebar/SessionTree.tsx"]) {
    const [result] = await eslint.lintText(
      'export const literal = /(?<=a)b/;\nexport const dynamic = new RegExp("(?<!a)b");',
      { filePath },
    );
    const rejected = result.messages.filter(m => m.ruleId === "no-restricted-syntax" && m.message.includes("lookbehind"));
    assert.deepEqual(rejected.map(m => m.line), [1, 2], filePath);
  }
});

test("mermaid and its parser are transpiled for old Safari", async () => {
  for (const name of ["mermaid", "@mermaid-js/parser"]) {
    const file = new URL(import.meta.resolve(name));
    const source = readFileSync(file, "utf8");
    const { code } = await transformWithOxc(source, file.pathname, { target: config.build.target });
    assert.doesNotMatch(code, /static\s*\{/, name + " still contains a static class block");
  }
});

test("Base UI primitives transpile cleanly for Safari 16.2 without lookbehind regexes", async () => {
  const baseModules = [
    "@base-ui/react/dialog",
    "@base-ui/react/switch",
    "@base-ui/react/popover",
    "@base-ui/react/menu",
    "@base-ui/react/tabs",
    "@base-ui/react/tooltip",
    "@base-ui/react/toggle",
    "@base-ui/react/toggle-group",
    "@base-ui/react/progress",
    "@base-ui/react/separator",
  ];
  for (const name of baseModules) {
    const file = new URL(import.meta.resolve(name));
    const source = readFileSync(file, "utf8");
    const { code } = await transformWithOxc(source, file.pathname, { target: config.build.target });
    assert.doesNotMatch(code, /static\s*\{/, `${name} contains an untranspiled static class block`);
    assert.doesNotMatch(code, /\(\?<[=!]/, `${name} contains a RegExp lookbehind unsupported on Safari < 16.4`);
  }
});

test("UI stylesheets avoid CSS features unsupported on Safari 16.2", () => {
  const UNSUPPORTED_SAFARI_16_2 = [
    { pattern: /@starting-style\b/, label: "@starting-style (Safari 17.5+)" },
    { pattern: /\blight-dark\s*\(/, label: "light-dark() (Safari 17.5+)" },
    { pattern: /\bfield-sizing\s*:/, label: "field-sizing (unsupported on Safari 16.2)" },
    { pattern: /\boklch\s*\(\s*from\b/, label: "relative oklch(from ...) syntax (Safari 16.4+)" },
  ];
  const offenders = [];
  for (const dir of ["apps/web/src/styles", "packages/ui/src"]) {
    for (const entry of readdirSync(new URL(`../../${dir}/`, import.meta.url), { recursive: true })) {
      if (!entry.endsWith(".css")) continue;
      const content = readFileSync(new URL(`../../${dir}/${entry}`, import.meta.url), "utf8");
      for (const { pattern, label } of UNSUPPORTED_SAFARI_16_2) {
        if (pattern.test(content)) offenders.push(`${dir}/${entry}: ${label}`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

test("the static React build keeps the same browser versions and embeds both version labels", () => {
  assert.deepEqual(config.build.target, ["chrome111", "edge111", "firefox111", "safari16.2", "ios16.2"]);
  assert.equal(JSON.parse(config.define["process.env.PI_WEB_DESKTOP_VERSION"]), packageJson.version);
  assert.equal(JSON.parse(config.define["process.env.PI_WEB_DESKTOP_PI_VERSION"]), packageJson.dependencies["@earendil-works/pi-coding-agent"]);
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { jsx: { runtime: "automatic" }, tsconfigPaths: true });
const React = await jiti.import("react");
const { renderToStaticMarkup } = await jiti.import("react-dom/server");
const { I18nProvider } = await jiti.import("@web/platform/I18nProvider");
const {
  BRAND_TEXT,
  PiWebTitle,
  SCRAMBLE_CHARS,
  VERSION_SHOWN_MS,
  brandVersionText,
  scrambleFrame,
  scrambleFrameCount,
} = await jiti.import("./PiWebTitle.tsx");
const { SIDEBAR_DEFAULT_WIDTH, SIDEBAR_MIN_WIDTH } = await jiti.import("../layout/panel-layout.ts");
const { getLocalePlugin, getSupportedLocales } = await jiti.import("../../../../../packages/i18n/src/registry.ts");

const css = await readFile(new URL("../../workspace/sidebar/sidebar.css", import.meta.url), "utf8");
const packageJson = JSON.parse(await readFile(new URL("../../../../../package.json", import.meta.url), "utf8"));

/** A rule's declarations (its first rule for the selector). */
function rule(selector) {
  const start = css.indexOf(`\n${selector} {`);
  assert.notEqual(start, -1, `${selector} not found`);
  return css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
}

/** A fixed sequence for Math.random's place. */
function sequence(...values) {
  let index = 0;
  return () => values[index++ % values.length];
}

test("the brand keeps the app version, a p and pi's version", () => {
  assert.equal(brandVersionText("0.11.0", "1.1.0"), "0.11.0p1.1.0");
  assert.equal(brandVersionText(undefined, undefined), "0.0.0p0.0.0");
  assert.equal(BRAND_TEXT, "Pi Web Desktop");
  assert.equal(VERSION_SHOWN_MS, 3000);
});

test("the scramble keeps the length and the spaces and settles left to right", () => {
  const target = BRAND_TEXT;
  const total = scrambleFrameCount(target);
  assert.equal(total, target.length * 4);
  // The first frame: nothing settled but the spaces, every character from the set.
  const first = scrambleFrame(target, 0, sequence(0, 0.5, 0.99));
  assert.equal(first.length, target.length);
  const next = sequence(0, 0.5, 0.99);
  for (const [index, char] of [...first].entries()) {
    assert.equal(char, target[index] === " " ? " " : SCRAMBLE_CHARS[Math.floor(next() * SCRAMBLE_CHARS.length)]);
  }
  // Halfway, the first half is final.
  assert.equal(scrambleFrame(target, total / 2, () => 0), "Pi Web AAAAAAA");
  // From the last frame on, the text itself; every frame before has its length.
  assert.equal(scrambleFrame(target, total), target);
  assert.equal(scrambleFrame(target, total + 5), target);
  for (let frame = 0; frame < total; frame++) assert.equal(scrambleFrame(target, frame).length, target.length);
  const versions = brandVersionText("0.11.0", "1.1.0");
  assert.equal(scrambleFrameCount(versions), versions.length * 4);
});

test("the brand is a button named for what its click shows, with the brand's text", () => {
  const html = renderToStaticMarkup(React.createElement(I18nProvider, null, React.createElement(PiWebTitle)));
  const app = process.env.PI_WEB_DESKTOP_VERSION ?? "0.0.0";
  const pi = process.env.PI_WEB_DESKTOP_PI_VERSION ?? "0.0.0";
  assert.equal(html, `<button type="button" class="sidebar-brand" aria-label="Pi Web Desktop ${app}, pi ${pi}">Pi Web Desktop</button>`);
  assert.doesNotMatch(html, /style=/, "no inline styles: its look is app/sidebar.css's");
  // In every language, with the visible name in it.
  for (const locale of getSupportedLocales()) {
    const label = getLocalePlugin(locale).messages["sidebar.brandLabel"];
    assert.ok(label?.startsWith(BRAND_TEXT), `${locale}: ${label}`);
    assert.match(label, /\{app\}[\s\S]*\{pi\}/);
  }
});

test("the brand's text sits in the chevron column and is never cut", async () => {
  const brand = rule(".sidebar-brand");
  // Its text in the chevron column: the tree's 6px inset and a toggle's 5px.
  const [marginLeft] = brand.match(/margin: 0 0 0 (\d+)px;/).slice(1).map(Number);
  const [paddingLeft] = brand.match(/padding: \d+px (\d+)px;/).slice(1).map(Number);
  assert.equal(marginLeft + paddingLeft, 6 + 5);

  // Beside New's +, search and Sort by date (36px each), the full name
  // fits on one line by default and on two lines at the minimum width.
  assert.match(brand, /(?:^|\s)font-family: var\(--font-mono\);/);
  assert.match(brand, /(?:^|\s)font-size: 15px;/);
  const compact = rule('.sidebar-header[data-fit="2"] .sidebar-brand');
  assert.match(compact, /font-size: 11px;/);
  assert.match(compact, /flex-shrink: 1;/);
  assert.match(compact, /white-space: normal;/);
  assert.match(compact, /overflow-wrap: anywhere;/);
  assert.match(compact, /line-height: 1\.2;/);
  const cells = 3 * 36;
  const VERSIONS_FIT_WIDTH = 217;
  const box = (text, fontSize) => marginLeft + 2 * paddingLeft + text.length * 0.6 * fontSize;
  assert.ok(box(BRAND_TEXT, 15) <= SIDEBAR_DEFAULT_WIDTH - 1 - cells, "the brand at 15px");
  for (const line of ["Pi Web", "Desktop"]) {
    assert.ok(box(line, 11) <= SIDEBAR_MIN_WIDTH - 1 - cells, `${line} at 11px`);
  }
  assert.ok(2 * (11 * 1.2) + 2 * 2 <= 36 - 1, "two lines and padding fit the toolbar");
  const piPackage = JSON.parse(await readFile(new URL("../../../../../node_modules/@earendil-works/pi-coding-agent/package.json", import.meta.url), "utf8"));
  // Today's versions, with room for a longer one.
  const versions = brandVersionText(packageJson.version, piPackage.version);
  const versionsRoom = VERSIONS_FIT_WIDTH - 1 - cells;
  assert.ok(box(versions, 11) <= versionsRoom, `${versions} at 11px`);
  assert.ok(box(`${versions}0`, 11) <= versionsRoom, "and a digit more");
});

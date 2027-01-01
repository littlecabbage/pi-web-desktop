import { readStyles } from "../../../../../tests/fixtures/web-styles.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import postcss from "postcss";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, {
  jsx: { runtime: "automatic" },
  tsconfigPaths: true,
});
const React = await jiti.import("react");
const { renderToStaticMarkup } = await jiti.import("react-dom/server");
const { MessageView } = await jiti.import("./MessageView.tsx");
const { I18nProvider } = await jiti.import("@web/platform/I18nProvider");

const css = postcss.parse(readStyles(new URL("../../styles/globals.css", import.meta.url)));

function declarations(selector) {
  const values = new Map();
  css.walkRules(rule => {
    if (!rule.selectors.includes(selector)) return;
    rule.walkDecls(({ prop, value }) => { values.set(prop, value); });
  });
  return values;
}

test("a user bubble's border is the theme's --user-border, blue where a theme sets none", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      I18nProvider,
      null,
      React.createElement(MessageView, {
        message: { role: "user", content: "Hi", timestamp: 1 },
        entryId: "entry",
        onFork: () => {},
        onEditContent: () => {},
      }),
    ),
  );

  assert.match(html, /border:1px solid var\(--user-border, rgba\(59,130,246,0\.2\)\)/);
  assert.equal(declarations('[data-theme="light"]').get("--user-border"), "var(--border)");
  assert.equal(declarations('[data-theme="dark"]').get("--user-border"), "var(--user-bg)");
});

test("a quote has its left rule and no fill, a table no stripes", () => {
  const quote = declarations(".markdown-body blockquote");
  assert.match(quote.get("border-inline-start"), /^[1-9][\d.]*px solid /);
  assert.equal(quote.has("background") || quote.has("background-color"), false);
  css.walkRules(/tbody\s+tr:nth-child\((?:even|odd|2n(?:\s*\+\s*1)?)\)/, rule => {
    rule.walkDecls(/^background(?:-color)?$/, () => assert.fail(rule.selector));
  });
});

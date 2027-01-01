import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true, jsx: { runtime: "automatic" } });
const { I18nProvider } = await jiti.import("@web/platform/I18nProvider");
const { SessionTitleAction } = await jiti.import("./SessionTitleAction.tsx");

test("the optional title action keeps its accessible name when the toolbar hides its label", () => {
  const render = mobile => renderToStaticMarkup(h(I18nProvider, null, h(SessionTitleAction, {
    sessionId: "example", mobile, saved: true, hasMessages: true, signal: new AbortController().signal,
  })));
  assert.match(render(false), /aria-label="Generate title"/);
  assert.doesNotMatch(render(false), /class="top-bar-label"/);
  assert.match(render(true), /aria-label="Generate title"/);
  assert.doesNotMatch(render(true), /class="top-bar-label"/);
});

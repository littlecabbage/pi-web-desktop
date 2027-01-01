import { readStyles } from "../../../../../tests/fixtures/web-styles.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { jsx: { runtime: "automatic" }, tsconfigPaths: true });
const React = await jiti.import("react");
const { renderToStaticMarkup } = await jiti.import("react-dom/server");
const { I18nProvider } = await jiti.import("@web/platform/I18nProvider");
const { TabBar } = await jiti.import("./TabBar.tsx");

function renderTabBar(count, onReorderTab) {
  const tabs = Array.from({ length: count }, (_, index) => ({ id: `t${index}`, label: `file-${index}.ts`, filePath: `/p/file-${index}.ts` }));
  return renderToStaticMarkup(React.createElement(I18nProvider, null,
    React.createElement(TabBar, { tabs, activeTabId: "t0", onSelectTab() {}, onCloseTab() {}, onReorderTab })));
}

test("right-panel tabs can be dragged when a reorder handler is provided", () => {
  assert.match(renderTabBar(2, () => {}), /role="tab"[^>]*draggable="true"/);
  assert.doesNotMatch(renderTabBar(2), /role="tab"[^>]*draggable="true"/);
});

test("overflowing tabs keep the whole bar: the strip has no scrollbar", () => {
  // The app's 10px (6px on touch) scrollbar took its height out of the 36px
  // bar: 36px tabs were clipped (#1225), stretched ones squeezed to 26px.
  const html = renderTabBar(12);
  assert.match(html, /<div role="tablist" class="tabbar-scroll\b/);
  const css = readStyles(new URL("../../styles/globals.css", import.meta.url));
  assert.match(css, /\.tabbar-scroll \{\s*scrollbar-width: none;\s*\}/);
  assert.match(css, /\.tabbar-scroll::-webkit-scrollbar \{\s*display: none;\s*\}/);
  const listClass = html.match(/<div role="tablist" class="([^"]+)"/)?.[1] ?? "";
  // The bar's height (36px, 44px on a phone or touch screen).
  assert.match(listClass, /\bh-\[var\(--top-bar-height\)\]/);
  assert.match(listClass, /\boverflow-x-auto\b/);
  assert.match(listClass, /\boverflow-y-hidden\b/);
  assert.match(listClass, /\bitems-stretch\b/);
  const tabClasses = [...html.matchAll(/<div role="tab"[^>]*class="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(tabClasses.length, 12);
  for (const tabClass of tabClasses) {
    assert.doesNotMatch(tabClass, /\bh-/);
    assert.match(tabClass, /\bitems-center\b/);
  }
});

test("file and non-file tabs share the UI font stack", () => {
  const html = renderToStaticMarkup(React.createElement(I18nProvider, null,
    React.createElement(TabBar, {
      tabs: [
        { id: "file", label: "README.md", filePath: "/p/README.md" },
        { id: "term", label: "Terminal", filePath: "/p", kind: "terminal" },
      ],
      activeTabId: "file",
      onSelectTab() {},
      onCloseTab() {},
    })));
  const labels = [...html.matchAll(/<span\b([^>]*)>(README\.md|Terminal)<\/span>/g)];
  assert.deepEqual(labels.map(([, , name]) => name), ["README.md", "Terminal"]);
  for (const [, attrs] of labels) {
    assert.doesNotMatch(attrs, /\bfont-(?:mono|serif)\b|font-family\s*:/);
  }
});

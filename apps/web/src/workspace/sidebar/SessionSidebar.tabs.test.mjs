import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { createJiti } from "jiti";

registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith(".module.css")) return nextLoad(url, context);
    return {
      format: "module",
      shortCircuit: true,
      source: "export default new Proxy({}, { get: (_, key) => String(key) });",
    };
  },
});

const jiti = createJiti(import.meta.url, {
  jsx: { runtime: "automatic" },
  tsconfigPaths: true,
});
const React = await jiti.import("react");
const { renderToStaticMarkup } = await jiti.import("react-dom/server");
const { I18nProvider } = await jiti.import("@web/platform/I18nProvider");
const { SessionSidebar } = await jiti.import("./SessionSidebar.tsx");

const h = React.createElement;
const noop = () => {};

function render(props = {}) {
  return renderToStaticMarkup(h(I18nProvider, null, h(SessionSidebar, {
    selectedSessionId: null,
    onSelectSession: noop,
    ...props,
  })));
}

/** The files tab's row of keys under the picker. */
function actionsRow(html) {
  const start = html.indexOf('<div class="sidebar-files-actions"');
  assert.notEqual(start, -1, "the files tab's keys are rendered");
  return html.slice(start, html.indexOf("</div>", start) + "</div>".length);
}

/** Each key's name and state, in order. */
function keyLabels(markup) {
  return [...markup.matchAll(/<button type="button"( disabled="")? title="([^"]+)" aria-label="\2"( aria-pressed="(true|false)")?( aria-expanded="(true|false)")?( aria-controls="[^"]+")?( aria-haspopup="menu")? class="[^"]+"/g)]
    .map((match) => `${match[2]}${match[1] ? " (disabled)" : ""}${match[4] ? ` pressed=${match[4]}` : ""}${match[6] ? ` expanded=${match[6]}` : ""}${match[8] ? " menu" : ""}`);
}

test("the Files tab offers the project picker before a folder is selected", () => {
  const html = render();
  assert.match(html, /role="group" aria-label="Project and worktree"/);
  assert.match(html, /aria-haspopup="menu" aria-expanded="false"[^>]*>.*Select project…/);
  assert.doesNotMatch(html, /sidebar-files-actions/);
});

test("the tabs layout renders its tabs, no brand and no files section header", () => {
  const html = render({ selectedCwd: "/work/alpha", onOpenTerminal: noop });
  assert.match(html, /role="tablist" aria-label="Sidebar view"/);
  assert.equal((html.match(/role="tab"/g) ?? []).length, 2);
  assert.doesNotMatch(html, /sidebar-brand|role="separator"/);
  // Both panels are tab panels; the files' is hidden behind its tab.
  assert.match(html, /<div id="session-sidebar-panel-files" role="tabpanel" aria-labelledby="session-sidebar-tab-files" hidden="" class="sidebar-panel sidebar-files-panel">/);
  // The picker's two boxes one under the other, then the keys.
  assert.match(html, /<div class="sidebar-files-head"><div class="project-picker is-stacked" role="group"/);
  // No file search key: the toolbar row's search is the tab's.
  assert.doesNotMatch(html, /aria-controls="file-search-input"/);
});

test("the files tab's keys: the folder's four, then the tree's two views, always the same", () => {
  const row = actionsRow(render({ selectedCwd: "/work/alpha", onOpenTerminal: noop }));
  assert.match(row, /^<div class="sidebar-files-actions" role="group" aria-label="File actions">/);
  // The changes view is there without changes too, disabled, and its count
  // is the tab's.
  assert.deepEqual(keyLabels(row), [
    "Open workspace terminal",
    "Upload to project root expanded=false menu",
    "New folder",
    "Refresh file list",
    "Show ignored files pressed=false",
    "0 changed files (disabled) pressed=false",
  ]);
  // The tree's views start at the right end.
  assert.match(row, /title="Show ignored files" aria-label="Show ignored files" aria-pressed="false" class="sidebar-tool-button sidebar-files-views-start"/);
  assert.equal((row.match(/sidebar-files-views-start/g) ?? []).length, 1);
  // All actions use the same icon size.
  assert.deepEqual([...row.matchAll(/<svg width="(\d+)" height="(\d+)"/g)].map((match) => `${match[1]}x${match[2]}`), Array(6).fill("14x14"));

  // Without a terminal the other five stay.
  assert.deepEqual(keyLabels(actionsRow(render({ selectedCwd: "/work/alpha" }))), [
    "Upload to project root expanded=false menu",
    "New folder",
    "Refresh file list",
    "Show ignored files pressed=false",
    "0 changed files (disabled) pressed=false",
  ]);
});

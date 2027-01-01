import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { jsx: { runtime: "automatic" }, tsconfigPaths: true });
const { createElement: h } = await jiti.import("react");
const { renderToStaticMarkup } = await jiti.import("react-dom/server");
const { GitChangesPanel } = await jiti.import("../../git/GitChangesPanel.tsx");
const { FileTree, FileTreeRow } = await jiti.import("./FileTreeRows.tsx");
const { enLocale } = await jiti.import("../../../../../../packages/i18n/src/messages/en.ts");
const { translateMessage } = await jiti.import("../../../../../../packages/i18n/src/format.ts");
const t = (key, params) => translateMessage("en", key, { en: enLocale.messages }, params);

test("one keyboard entry leads into nested files with distinct expansion and selection", () => {
  const html = renderToStaticMarkup(h(FileTree, { label: "Files" },
    h(FileTreeRow, { depth: 0, expanded: true }, "src"),
    h(FileTreeRow, { depth: 1, "aria-current": true, openMenu() {} }, "index.ts"),
    h(FileTreeRow, { depth: 0, expanded: false }, "docs")));
  assert.equal(html.match(/tabindex="0"/g)?.length, 1);
  assert.equal(html.match(/role="treeitem"/g)?.length, 3);
  assert.match(html, /aria-level="1"[^>]*aria-expanded="true"[^>]*>src</);
  assert.match(html, /aria-level="2"[^>]*aria-selected="true"[^>]*aria-keyshortcuts="Shift\+F10"[^>]*>index.ts</);
  assert.match(html, /aria-level="1"[^>]*aria-expanded="false"[^>]*>docs</);
});

function renderChanges(extra) {
  return renderToStaticMarkup(h(GitChangesPanel, {
    cwd: "/repo", dedicated: true, collapsed: false, activeFilePath: "/repo/z.ts",
    mobile: false, menuPath: null, onOpenFile() {}, onMenu() {}, t, ...extra,
  }));
}

test("changes preserve Git order, line counts, current file and accessible status labels", () => {
  const status = {
    isGitRepository: true, additions: 48, deletions: 7,
    files: [
      { filePath: "/repo/z.ts", status: "renamed", code: "R" },
      { filePath: "/repo/src/a.ts", status: "deleted", code: "D" },
    ],
  };
  const html = renderChanges({ status });
  assert.ok(html.indexOf("z.ts") < html.indexOf("a.ts"));
  assert.match(html, />\+48</);
  assert.match(html, />-7</);
  assert.match(html, /aria-label="Renamed"/);
  assert.match(html, /aria-label="Deleted"/);
  assert.equal(html.match(/aria-current="true"/g)?.length, 1);
  assert.equal(html.match(/aria-keyshortcuts="Shift\+F10"/g)?.length, 2);
  assert.equal(renderChanges({ status, collapsed: true }), "");
});

test("only the dedicated changes view owns Git loading and failure notices", () => {
  assert.match(renderChanges({ status: undefined }), /role="status"/);
  assert.match(renderChanges({ status: null }), /role="alert"/);
  assert.equal(renderChanges({ status: null, dedicated: false }), "");
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const LAZY_PANELS = [
  "FileViewer",
  "SettingsPanel",
  "ProjectTrustDialog",
  "SystemPromptPanel",
  "ToolDefinitionsPanel",
  "DebugPanel",
  "TerminalPanel",
];

test("AppShell dynamically loads default-closed heavy panels without static value imports", async () => {
  const shellSource = (await Promise.all([
  "./lazy-panels.ts",
  "./AppShell.tsx",
  "./layout/createWorkspaceLayout.tsx",
  "./panels/TopPanelHost.tsx",
  "./panels/SettingsHost.tsx",
].map(file => readFile(new URL(file, import.meta.url), "utf8")))).join("\n");

  const panel = await readFile(new URL("./lazy-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /await loadPagePart\(load\)/);
  assert.match(panel, /<Suspense fallback=\{null\}>/);

  for (const name of LAZY_PANELS) {
    const dynamicDecl = new RegExp(
      `const ${name} = lazyPanel\\(\\(\\) => import\\("\\.\\./(?:workspace|settings|chat|debug)/(?:[a-z-]+/)*${name}"\\)\\.then\\(\\(mod\\) => mod\\.${name}\\)\\);`,
    );
    assert.match(shellSource, dynamicDecl, `${name} should be loaded through a local Suspense boundary`);

    const staticValueImport = new RegExp(
      `^import\\s+(?!type\\b)[^;]*?from\\s+["']\\.\\./(?:workspace|settings|chat|debug)/(?:[a-z-]+/)*${name}["'];`,
      "m",
    );
    assert.doesNotMatch(
      shellSource,
      staticValueImport,
      `${name} must not have a static value import in AppShell.tsx`,
    );
  }
});


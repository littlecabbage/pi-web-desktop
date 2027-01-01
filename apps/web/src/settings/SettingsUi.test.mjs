import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("every add pane chooses its scope in one place: the save target under its title", async () => {
  const panes = {
    SkillsConfig: await read("./skills/AddSkillPanel.tsx"),
    PluginsConfig: await read("./plugins/AddPluginPanel.tsx"),
    AgentsConfig: await read("./agents/AgentsConfig.tsx"),
    McpAddServer: await read("./mcp/McpAddServer.tsx"),
  };
  for (const [name, source] of Object.entries(panes)) {
    assert.ok(source, name);
    assert.match(source, /<ConfigSaveTarget[\s\S]*?label=\{t\("config\.saveTo"\)\}[\s\S]*?path=\{/, name);
    assert.doesNotMatch(source, /<ConfigScopeSwitch/, `${name} uses the shared row, not a switch of its own`);
  }
});

test("the MCP panel's reasons are visible text, never only a tooltip", async () => {
  const mcp = (await Promise.all([
    "./mcp/McpConfig.tsx", "./mcp/McpConfigView.tsx", "./mcp/McpServerList.tsx", "./mcp/McpStatus.tsx",
    "./mcp/McpCodeMode.tsx", "./mcp/McpFieldChips.tsx", "./mcp/McpServerDetail.tsx",
  ].map(read))).join("\n");
  // The panel's own title is the only one: no reason hides in a tooltip.
  assert.deepEqual(mcp.match(/\btitle=\{[^}]*\}/g), ['title={t("settings.mcp")}']);
});

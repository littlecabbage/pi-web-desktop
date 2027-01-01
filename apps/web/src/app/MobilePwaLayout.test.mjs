import { readStyles } from "../../../../tests/fixtures/web-styles.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const settingsCssSource = readStyles(new URL("../settings/settings.css", import.meta.url));
const chatWindowSource = await readFile(new URL("../chat/ChatWindow.tsx", import.meta.url), "utf8");
const chatToolbarSource = await readFile(new URL("../chat/composer/ComposerToolbar.tsx", import.meta.url), "utf8");
const chatInputSource = await readFile(new URL("../chat/composer/ChatInput.tsx", import.meta.url), "utf8");
const extensionStatusBarSource = await readFile(new URL("../chat/extensions/ExtensionStatusBar.tsx", import.meta.url), "utf8");
const mcpConfigSource = (await Promise.all([
  "../settings/mcp/McpConfig.tsx", "../settings/mcp/McpConfigView.tsx", "../settings/mcp/McpServerList.tsx", "../settings/mcp/McpServerDetail.tsx", "../settings/mcp/McpFieldChips.tsx", "../settings/mcp/McpStatus.tsx", "../settings/mcp/McpCodeMode.tsx",
].map(file => readFile(new URL(file, import.meta.url), "utf8")))).join("\n");
const mcpSignInSource = await readFile(new URL("../settings/mcp/McpSignIn.tsx", import.meta.url), "utf8");
const mcpAddSource = await readFile(new URL("../settings/mcp/McpAddServer.tsx", import.meta.url), "utf8");
const newSessionBarSource = await readFile(new URL("../workspace/projects/NewSessionContextBar.tsx", import.meta.url), "utf8");

test("every class the keyboard-open rules target exists on its component", () => {
  // Every selector the keyboard rules target must exist on the element it
  // means; a renamed class would otherwise leave the rule silently dead.
  assert.match(chatToolbarSource, /className="chat-input-controls"/);
  assert.match(chatInputSource, /className=\{compact \? undefined : "chat-input-shell"\}/);
  assert.match(extensionStatusBarSource, /className=\{`extension-status-shelf/);
  assert.match(chatWindowSource, /className="chat-content /);
  assert.match(newSessionBarSource, /<div className="new-session-context">/);
});

test("every .mcp-* rule in settings.css matches a class the MCP panel renders, and back", () => {
  // Every .mcp-* rule targets a class the panel (its Sign-in row, its add pane) renders, and every
  // class it renders has a rule, so a rename cannot leave a phone rule silently dead.
  const styled = new Set([...settingsCssSource.matchAll(/\.(mcp-[a-z-]+)/g)].map((match) => match[1]));
  const rendered = new Set([...`${mcpConfigSource}\n${mcpSignInSource}\n${mcpAddSource}`.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)]
    .flatMap((match) => (match[1] ?? match[2]).split(/\s+/))
    .filter((name) => name.startsWith("mcp-")));
  assert.deepEqual([...styled].sort(), [...rendered].sort());
});

import assert from "node:assert/strict";
import "../__fixtures__/css-modules.mjs";
import test from "node:test";
import { createJiti } from "jiti";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const jiti = createJiti(import.meta.url, { jsx: { runtime: "automatic" }, tsconfigPaths: true });
const agent = await jiti.import("@web/sessions/useAgentSession");
// A static render cannot finish the initial history request. Supply just the
// ready/running flags for the loaded session, preserving the actual hook state.
const { useAgentSession } = agent;
agent.useAgentSession = function useWorkspaceSession(options) {
  const state = useAgentSession(options);
  return options.session?.id === "loading" ? state : {
    ...state,
    history: { ...state.history, loading: false },
    runtime: { ...state.runtime, agentRunning: !!options.sessionRunning },
  };
};
const { ChatWindow } = await jiti.import("@web/chat/ChatWindow");
const { I18nProvider } = await jiti.import("@web/platform/I18nProvider");
const { setDraft, clearDraft } = await jiti.import("@web/storage/draft-store");
const session = { id: "desktop-file-chat", cwd: "/project", path: "/project/session.jsonl" };

function render(props = {}) {
  return renderToStaticMarkup(createElement(I18nProvider, null, createElement(ChatWindow, {
    session, newSessionCwd: null, newSessionDraftKey: null,
    onSoundToggle() {}, onToggleTerminal() {},
    workspaceFile: createElement("article", null, "README.md"),
    ...props,
  })));
}

test("a file occupies the transcript area while the running chat and its draft stay mounted", (t) => {
  setDraft(session.id, { value: "Draft under the file", images: [] });
  t.after(() => clearDraft(session.id));
  const chat = render({ sessionRunning: true });
  const file = render({ sessionRunning: true, fileActive: true });
  for (const html of [chat, file]) {
    assert.match(html, /class="chat-transcript"/);
    assert.match(html, /<textarea[^>]*>Draft under the file<\/textarea>/);
    assert.match(html, /title="Stop agent"/);
    assert.match(html, /<article>README.md<\/article>.*<textarea/);
  }
  assert.match(chat, /<div hidden=""[^>]*><article>README.md/);
  assert.match(chat, /chat-scroll-to-bottom/);
  assert.doesNotMatch(chat, /<div inert=""[^>]*scrollbar-gutter:stable/);
  assert.doesNotMatch(file, /<div hidden=""[^>]*><article>|chat-scroll-to-bottom/);
  assert.match(file, /<div inert=""[^>]*scrollbar-gutter:stable[^>]*visibility:hidden/);
});

test("the terminal toggle reflects its state, skips sound inside the desktop composer, and stays out of panel chats", () => {
  for (const open of [false, true]) {
    const html = render({ terminalOpen: open });
    const buttons = [...html.matchAll(/<button\b[^>]*title="([^"]+)"[^>]*>/g)];
    assert.equal(buttons.findIndex((b) => b[1] === "Disable completion sound"), -1);
    const terminal = buttons.find((b) => b[1] === (open ? "Hide terminal" : "Open workspace terminal"));
    assert.ok(terminal, "terminal toggle renders");
    assert.ok(terminal[0].includes('aria-expanded="' + open + '"'));
    assert.match(html, /<\/svg>Terminal<\/button>/);
  }
  assert.doesNotMatch(render({ panel: true }), /Open workspace terminal/);
  assert.doesNotMatch(render({ onToggleTerminal: undefined }), /Open workspace terminal/);
});

test("sound toggle sits at the end of the bottom-left bar and composer stats omit cost", async () => {
  const { readFile } = await import("node:fs/promises");
  const appShell = (await Promise.all([
  "../app/toolbar/createComposerStats.tsx",
  "../app/toolbar/createBottomBar.tsx",
  "../app/toolbar/createMinimapToggle.tsx",
  "../app/toolbar/AppToolbar.tsx",
  "../app/layout/ChatWorkspace.tsx",
].map(file => readFile(new URL(file, import.meta.url), "utf8")))).join("\n");
  const composerStats = appShell.slice(appShell.indexOf("const renderComposerSessionStats"), appShell.indexOf("const renderBottomBarActions"));
  assert.doesNotMatch(composerStats, /costText|formatCostShort|session\.cost/);
  const bottomActions = appShell.slice(appShell.indexOf("const renderBottomBarActions"), appShell.indexOf("const renderMinimapToggle"));
  assert.match(bottomActions, /iconBtn\("debug"[\s\S]*?iconBtn\("sound"/);
});

test("a selected file remains readable while the conversation loads", () => {
  const html = render({ fileActive: true, session: { ...session, id: "loading" } });
  assert.match(html, /<article>README.md<\/article>/);
  assert.doesNotMatch(html, /<textarea/);
});

test("workspace bar uses a clean session tab and segmented layout switcher beside theme switch", async () => {
  const { readFile } = await import("node:fs/promises");
  const appShell = (await Promise.all([
  "../app/toolbar/createComposerStats.tsx",
  "../app/toolbar/createBottomBar.tsx",
  "../app/toolbar/createMinimapToggle.tsx",
  "../app/toolbar/AppToolbar.tsx",
  "../app/layout/ChatWorkspace.tsx",
].map(file => readFile(new URL(file, import.meta.url), "utf8")))).join("\n");
  assert.doesNotMatch(appShell, /M19 12H5M12 19l-7-7 7-7/);
  assert.doesNotMatch(appShell, /data-file-scope/);
  assert.match(appShell, /<SingleToggleGroup[^\n]*\s+className="workspace-segments workspace-icons" data-workspace-layout/);
  assert.match(appShell, /files\.singleView/);
  assert.match(appShell, /files\.splitSession/);
  assert.match(appShell, /data-session-split=\{splitActive \? "true" : undefined\}/);
  assert.match(appShell, /<\/SingleToggleGroup>\s*\)\}\s*\{workspaceBar && <ThemeSwitch \/>\}/);
});

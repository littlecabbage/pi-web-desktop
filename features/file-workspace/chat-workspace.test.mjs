import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { createJiti } from "jiti";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith(".module.css")) return nextLoad(url, context);
    return { format: "module", shortCircuit: true, source: "export default new Proxy({}, { get: (_, key) => String(key) });" };
  },
});
const jiti = createJiti(import.meta.url, { jsx: { runtime: "automatic" }, tsconfigPaths: true });
const agent = await jiti.import("@/hooks/useAgentSession");
// A static render cannot finish the initial history request. Supply just the
// ready/running flags for the loaded session, preserving the actual hook state.
const { useAgentSession } = agent;
agent.useAgentSession = function useWorkspaceSession(options) {
  const state = useAgentSession(options);
  return options.session?.id === "loading" ? state : { ...state, loading: false, agentRunning: !!options.sessionRunning };
};
const { ChatWindow } = await jiti.import("@/components/ChatWindow");
const { I18nProvider } = await jiti.import("@/hooks/useI18n");
const { setDraft, clearDraft } = await jiti.import("@/lib/draft-store");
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

test("the terminal toggle follows sound, reflects its state and stays out of panel chats", () => {
  for (const open of [false, true]) {
    const html = render({ terminalOpen: open });
    const buttons = [...html.matchAll(/<button\b[^>]*title="([^"]+)"[^>]*>/g)];
    const sound = buttons.findIndex((b) => b[1] === "Disable completion sound");
    assert.notEqual(sound, -1);
    assert.equal(buttons[sound + 1][1], open ? "Hide terminal" : "Open workspace terminal");
    assert.ok(buttons[sound + 1][0].includes('aria-expanded="' + open + '"'));
    assert.match(html, /<\/svg>Terminal<\/button>/);
  }
  assert.doesNotMatch(render({ panel: true }), /Open workspace terminal/);
  assert.doesNotMatch(render({ onToggleTerminal: undefined }), /Open workspace terminal/);
});

test("a selected file remains readable while the conversation loads", () => {
  const html = render({ fileActive: true, session: { ...session, id: "loading" } });
  assert.match(html, /<article>README.md<\/article>/);
  assert.doesNotMatch(html, /<textarea/);
});

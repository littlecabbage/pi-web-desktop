import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { claimDoneChime, DONE_CHIME_SAME_EVENT_MS } = await jiti.import("../../lib/done-chime.ts");

test("Home gives the sidebar no selected session while the workspace stays mounted", async () => {
  const app = await readFile(new URL("../../components/AppShell.tsx", import.meta.url), "utf8");
  const markup = app.slice(app.indexOf("<SessionSidebar"), app.indexOf("controlRef={sidebarControlRef}"));
  assert.match(markup, /selectedSessionId=\{home\.open \? null : \(selectedSession\?\.id \?\? null\)\}/);
  assert.match(markup, /mountedSessionId=\{selectedSession\?\.id \?\? null\}/);
  const sidebar = await readFile(new URL("../../components/SessionSidebar.tsx", import.meta.url), "utf8");
  assert.match(sidebar, /if \(s\.id === mountedSessionIdRef\.current\) select\(\)/);
  assert.match(sidebar, /if \(id === mountedSessionIdRef\.current\) return;\s*if \(immediate\) void prefetchSessionView/);
  const surface = await readFile(new URL("./HomeView.tsx", import.meta.url), "utf8");
  assert.match(surface, /const showComposer = open && !!props\.freshCwd;/);
  assert.match(surface, /hidden=\{open && !showComposer\}>\s*\{children\}/);
  assert.match(app, /freshCwd=\{selectedSession \? null : effectiveNewSessionCwd\}/);
  assert.match(app, /if \(!initialNavigation\.sessionId && !initialNavigation\.requestedCwd\) \{\s*skipWorkspaceRestoreRef\.current = true;/);
  const banner = await readFile(new URL("./HomeBanner.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(banner, /returnAction|onReturn|copy\.back/);
  const copy = await readFile(new URL("./copy.ts", import.meta.url), "utf8");
  assert.doesNotMatch(copy, /\bback\b/);
  const openHomeBlock = app.slice(app.indexOf("const openHome = () => {"), app.indexOf("const openHomeSearch = () => {"));
  assert.match(openHomeBlock, /invalidateWorkspaceRestore\(\);/);
  assert.match(openHomeBlock, /setSelectedSession\(null\);/);
  assert.match(openHomeBlock, /router\.replace\(typeof window !== "undefined" \? window\.location\.pathname : "\/", \{ scroll: false \}\);/);
  const toolbarMarkup = app.slice(app.indexOf("<HomeToolbar"), app.indexOf("{isMobile && !home.open && ("));
  assert.doesNotMatch(toolbarMarkup, /onReturn/);
});

test("the mounted chat and background poll share one completion claim in either delivery order", () => {
  for (const pollFirst of [false, true]) {
    const record = new Map();
    const storage = {
      getItem: (key) => record.get(key) ?? null,
      setItem: (key, value) => record.set(key, value),
    };
    const chimeFromChat = (now) => claimDoneChime(["hidden-chat"], now - DONE_CHIME_SAME_EVENT_MS, now, storage);
    const chimeFromPoll = (now) => claimDoneChime(["hidden-chat"], 8000, now, storage);
    const [first, second] = pollFirst ? [chimeFromPoll, chimeFromChat] : [chimeFromChat, chimeFromPoll];
    assert.equal(first(10000), true);
    assert.equal(second(10250), false);
    assert.equal(claimDoneChime(["other-session"], 8000, 10500, storage), true);
  }
});

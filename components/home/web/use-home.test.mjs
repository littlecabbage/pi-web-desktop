import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createJiti } from "jiti";
import { renderHook } from "../../../apps/web/src/hooks/__fixtures__/react-hook-shim.mjs";

const shim = fileURLToPath(new URL("../../../apps/web/src/hooks/__fixtures__/react-hook-shim.mjs", import.meta.url));
const jiti = createJiti(import.meta.url, { tsconfigPaths: true, alias: { react: shim } });
const { useWorkspaceView, useWorkspaceActions } = await jiti.import("@web/app/navigation/use-workspace-view");
const { homePreference } = await jiti.import("./preference.ts");
const { getInitialNavigation } = await jiti.import("../../../apps/web/src/app/navigation/initial-navigation.ts");

function useHome() {
  const { sessionId, requestedCwd } = getInitialNavigation(window.location.searchParams);
  return useWorkspaceView(homePreference, !!(sessionId || requestedCwd));
}

const { getTabOpen, setTabOpenNewSession, setTabOpenSession } = await jiti.import("../../../apps/web/src/storage/tab-session.ts");

const origin = "http://localhost:30142";

function tab(t, { storageAvailable = true } = {}) {
  const storage = new Map();
  const sessionStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  t.mock.method(globalThis, "fetch", () => assert.fail("Home state never fetches a workspace"));
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
  const openDocument = (address, type = "navigate") => {
    const value = {
      target: new EventTarget(),
      addEventListener(...args) { this.target.addEventListener(...args); },
      dispatchEvent(event) { return this.target.dispatchEvent(event); },
      performance: { getEntriesByType: () => [{ type }] },
      location: new URL(address, origin),
      get sessionStorage() {
        if (!storageAvailable) throw new DOMException("Storage disabled", "SecurityError");
        return sessionStorage;
      },
    };
    Object.defineProperty(globalThis, "window", { configurable: true, value });
  };
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "window", descriptor);
    else delete globalThis.window;
  });
  return openDocument;
}

test("root navigation and return visits land on Home with workspace memory intact", (t) => {
  const openDocument = tab(t);
  openDocument("/");
  const direct = renderHook(useHome);
  assert.equal(direct.result.open, true);
  direct.unmount();
  setTabOpenSession("remembered");

  openDocument("/");
  const revisit = renderHook(useHome);
  assert.equal(revisit.result.open, true);
  assert.deepEqual(getTabOpen(), { kind: "session", sessionId: "remembered" });
  revisit.unmount();
  setTabOpenNewSession("/draft");

  openDocument("/?sidebar=collapsed&theme=dark");
  const appearance = renderHook(useHome);
  assert.equal(appearance.result.open, true);
  assert.deepEqual(getTabOpen(), { kind: "new", cwd: "/draft" });
  assert.equal(window.location.search, "?sidebar=collapsed&theme=dark");
  appearance.unmount();
});

test("fresh session and cwd links override a previous Home visit", (t) => {
  const openDocument = tab(t);
  const target = "/?session=linked&theme=dark";
  const folder = "/?cwd=%2Fproject&sidebar=collapsed";
  for (const destination of [target, folder]) {
    openDocument("/");
    const home = renderHook(useHome);
    assert.equal(home.result.open, true);
    home.unmount();

    openDocument(destination);
    const linked = renderHook(useHome);
    assert.equal(linked.result.open, false);
    assert.equal(window.location.href, new URL(destination, origin).href);
    linked.unmount();
  }
});

test("manually opened Home survives a same-document remount and a reload on a session URL", (t) => {
  const openDocument = tab(t);
  const destination = "/pi?session=original";
  openDocument(destination);
  const initial = renderHook(useHome);
  assert.equal(initial.result.open, false);
  initial.result.show();
  initial.flush();
  assert.equal(initial.result.open, true);
  initial.unmount();

  const remounted = renderHook(useHome);
  assert.equal(remounted.result.open, true, "a same-document workspace remount keeps Home visible");
  remounted.unmount();

  openDocument(destination, "reload");
  const reloaded = renderHook(useHome);
  assert.equal(reloaded.result.open, true);
  assert.equal(window.location.search, "?session=original");
  reloaded.result.close();
  reloaded.flush();
  reloaded.unmount();

  openDocument(destination, "reload");
  const linked = renderHook(useHome);
  assert.equal(linked.result.open, false);
  linked.unmount();
});

test("default Home survives its background workspace writing a cwd and keeps that view on reload", (t) => {
  const openDocument = tab(t);
  openDocument("/");
  const page = renderHook(useHome);
  assert.equal(page.result.open, true);
  window.location.search = "?cwd=%2Fremembered";
  page.remount();
  assert.equal(page.result.open, true);
  page.unmount();

  openDocument("/?cwd=%2Fremembered", "reload");
  const reloaded = renderHook(useHome);
  assert.equal(reloaded.result.open, true);
  reloaded.unmount();
});

test("closing default Home persists through Strict Mode effect replay and a same-document remount", (t) => {
  const openDocument = tab(t);
  openDocument("/");
  const page = renderHook(useHome);
  page.remount();
  assert.equal(page.result.open, true);
  page.result.close();
  page.flush();
  page.remount();
  assert.equal(page.result.open, false);
  page.unmount();

  const remounted = renderHook(useHome);
  assert.equal(remounted.result.open, false);
  remounted.result.show();
  remounted.flush();
  assert.equal(remounted.result.open, true);
  remounted.unmount();
});

test("default, explicit and manual navigation still work when session storage is blocked", (t) => {
  const openDocument = tab(t, { storageAvailable: false });
  openDocument("/?sidebar=collapsed");
  const home = renderHook(useHome);
  assert.equal(home.result.open, true);
  home.result.close();
  home.flush();
  assert.equal(home.result.open, false);
  home.unmount();

  const sameDocument = renderHook(useHome);
  assert.equal(sameDocument.result.open, false);
  sameDocument.unmount();

  openDocument("/?cwd=%2Flinked", "reload");
  const linked = renderHook(useHome);
  assert.equal(linked.result.open, false);
  linked.result.show();
  linked.flush();
  assert.equal(linked.result.open, true);
  linked.unmount();
});

test("a startup session resolving behind Home updates the workspace without dismissing Home", (t) => {
  const openDocument = tab(t);
  openDocument("/");
  const picked = [];
  const start = [];
  const page = renderHook(() => {
    const home = useHome();
    const actions = useWorkspaceActions(home.close, (...args) => picked.push(args), () => {}, (...args) => start.push(args));
    return { ...home, ...actions };
  });
  assert.equal(page.result.open, true);
  const session = { id: "slow" };
  page.result.onSelectSession(session, true);
  page.flush();
  assert.equal(page.result.open, true);

  page.result.onSelectSession({ id: "picked" }, false, "entry");
  page.flush();
  assert.equal(page.result.open, false);
  assert.deepEqual(picked, [[session, true], [{ id: "picked" }, false, "entry"]]);

  page.result.show();
  page.flush();
  page.result.onNewSession("new", "/elsewhere");
  page.flush();
  assert.equal(page.result.open, false);
  assert.deepEqual(start, [["new", "/elsewhere"]]);
  page.unmount();
});

test("a missing or disabled view ignores stale recovery state, and re-enable keeps the workspace", t => {
  const navigate = tab(t);
  navigate("/?session=original", "reload");
  window.sessionStorage.setItem("pi-web-desktop:home", "/");
  const page = renderHook(({ view }) => useWorkspaceView(view, true), {});
  assert.equal(page.result.open, false);
  page.rerender({ view: homePreference });
  assert.equal(page.result.open, true);
  page.rerender({});
  assert.equal(page.result.open, false);
  assert.equal(window.sessionStorage.getItem("pi-web-desktop:home"), "");
  page.rerender({ view: homePreference });
  assert.equal(page.result.open, false);
  page.unmount();
});

test("a late activation cannot take over after the user starts typing", t => {
  const navigate = tab(t);
  navigate("/");
  const page = renderHook(({ view }) => useWorkspaceView(view, false), {});
  window.dispatchEvent(new Event("input"));
  page.rerender({ view: homePreference });
  assert.equal(page.result.open, false);
  page.result.show();
  page.flush();
  assert.equal(page.result.open, true);
  page.unmount();
});

test("a failing view preference cannot block startup or returning to the chat", t => {
  const navigate = tab(t);
  navigate("/");
  const broken = () => { throw new Error("Failed preference"); };
  const view = { remember: broken, restore: broken };
  const page = renderHook(() => useWorkspaceView(view, false));
  assert.equal(page.result.open, false);
  page.result.show();
  page.flush();
  assert.equal(page.result.open, true);
  page.result.close();
  page.flush();
  assert.equal(page.result.open, false);
  page.unmount();
});

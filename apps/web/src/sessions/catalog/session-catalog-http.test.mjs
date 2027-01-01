import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createJiti } from "jiti";

const shimPath = fileURLToPath(new URL("../../hooks/__fixtures__/react-hook-shim.mjs", import.meta.url));
const jiti = createJiti(import.meta.url, { tsconfigPaths: true, alias: { react: shimPath } });
const { renderHook } = await import(pathToFileURL(shimPath).href);
const { useSessionCatalog } = await jiti.import("./useSessionCatalog.ts");

const settle = async () => { for (let index = 0; index < 10; index++) await new Promise((resolve) => setImmediate(resolve)); };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function setUp(t, runningAnswer) {
  const replaced = [];
  const document = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const location = { pathname: "/", search: "?session=abc", replace: (url) => replaced.push(url) };
  const saved = { fetch: globalThis.fetch, document: globalThis.document, window: globalThis.window };
  globalThis.document = document;
  globalThis.window = Object.assign(new EventTarget(), { location });
  globalThis.fetch = async (url) => (String(url).startsWith("/api/agent/running")
    ? runningAnswer()
    : json({ sessions: [], version: 1 }));
  let hook;
  t.after(() => {
    hook?.unmount();
    Object.assign(globalThis, saved);
  });
  hook = renderHook(() => useSessionCatalog({ refreshKey: 0, noteUiRevision: () => {} }));
  const poll = async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
  };
  return { replaced, poll };
}

test("an unauthorized polling response leaves the current session open", async (t) => {
  const { replaced, poll } = setUp(t, () => new Response("Unauthorized", { status: 401 }));
  await settle();
  await poll();
  assert.deepEqual(replaced, []);
});

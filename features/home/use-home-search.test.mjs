import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createJiti } from "jiti";
import { renderHook } from "../../apps/web/src/hooks/__fixtures__/react-hook-shim.mjs";

const shim = fileURLToPath(new URL("../../apps/web/src/hooks/__fixtures__/react-hook-shim.mjs", import.meta.url));
const jiti = createJiti(import.meta.url, { tsconfigPaths: true, alias: { react: shim } });
const { useHomeSearchFocus } = await jiti.import("./use-home-search.ts");

test("opening search from Home waits for a previously hidden sidebar field", (t) => {
  const page = renderHook(({ sidebarVisible, sessionsSelected }) =>
    useHomeSearchFocus(sidebarVisible && sessionsSelected), { sidebarVisible: false, sessionsSelected: false });
  const focus = t.mock.fn();
  page.result.input.current = { focus };
  page.result.requestFocus();
  assert.equal(focus.mock.callCount(), 0);

  page.rerender({ sidebarVisible: true, sessionsSelected: false });
  assert.equal(focus.mock.callCount(), 0, "the Files tab does not expose the search field");
  page.rerender({ sidebarVisible: true, sessionsSelected: true });
  assert.equal(focus.mock.callCount(), 1);
  page.rerender({ sidebarVisible: false, sessionsSelected: true });
  page.rerender({ sidebarVisible: true, sessionsSelected: true });
  assert.equal(focus.mock.callCount(), 1, "an ordinary sidebar toggle does not take focus again");
  page.unmount();
});

test("Home focuses an already drawn search field immediately", (t) => {
  const page = renderHook(() => useHomeSearchFocus(true));
  const focus = t.mock.fn();
  page.result.input.current = { focus };
  page.result.requestFocus();
  assert.equal(focus.mock.callCount(), 1);
  page.unmount();
});

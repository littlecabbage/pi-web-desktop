import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createJiti } from "jiti";
import { renderHook } from "../../../apps/web/src/hooks/__fixtures__/react-hook-shim.mjs";

const shim = fileURLToPath(new URL("../../../apps/web/src/hooks/__fixtures__/react-hook-shim.mjs", import.meta.url));
const jiti = createJiti(import.meta.url, { tsconfigPaths: true, alias: { react: shim } });
const { useSessionUiState } = await jiti.import("../../../apps/web/src/sessions/preferences/useSessionUiState.ts");
const { listSessionFamilies } = await jiti.import("../../../packages/contracts/src/session-family.ts");
const { arrangeHomeProjects, homeCatalog, projectPinChange, rollbackPinnedSlot, updatePinnedSlot } = await jiti.import("./home-projects.ts");

const row = {
  id: "chat", path: "/sessions/chat.jsonl", cwd: "/project", projectRoot: "/project", projectKey: "project",
  created: "2026-12-01T12:00:00.000Z", modified: "2026-12-01T12:00:00.000Z",
  messageCount: 1, firstMessage: "Hi",
};

test("a refused Home pin rolls both Home and the sidebar back through the shared writer", async (t) => {
  const refused = Promise.withResolvers();
  const requests = [];
  const initial = { version: 1, revision: 1, projects: {}, sessions: {} };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const method = init.method ?? "GET";
    assert.equal(url, "/api/sessions/ui-state");
    requests.push(method);
    if (method === "GET") return Response.json({ state: initial });
    assert.deepEqual(JSON.parse(init.body), { action: "pin-project", projectKey: "project", root: "/project", pinned: true });
    return refused.promise;
  });
  const state = renderHook(useSessionUiState);
  t.after(() => state.unmount());
  await new Promise((resolve) => setImmediate(resolve));
  state.flush();
  assert.equal(state.result.synced, true);

  const families = listSessionFamilies([row]);
  const readHome = () => homeCatalog({ families, uiState: state.result.state, runningIds: new Set(), detailsReady: true, failed: false });
  const initialCatalog = readHome();
  const displayed = arrangeHomeProjects(initialCatalog.pinned, initialCatalog.recent, [null, null, null, null]);
  const [project] = displayed;
  const optimisticSlots = updatePinnedSlot(displayed, [null, null, null, null], project.key, 0, true);
  const writing = state.result.apply(projectPinChange(project, true));
  state.flush();
  assert.deepEqual(Object.keys(state.result.state.projects), ["project"], "the sidebar sees the optimistic pin");
  assert.deepEqual(readHome().pinned, initialCatalog.recent);
  assert.deepEqual(readHome().recent, []);
  assert.deepEqual(optimisticSlots, ["project", null, null, null]);

  refused.resolve(Response.json({ error: "locked" }, { status: 409 }));
  assert.equal(await writing, false, "Home receives the failed save for its notice");
  state.flush();
  assert.deepEqual(state.result.state.projects, {});
  assert.deepEqual(readHome().pinned, []);
  assert.equal(readHome().recent.length, 1);
  assert.deepEqual(rollbackPinnedSlot(optimisticSlots, project.key, 0, true), [null, null, null, null]);
  assert.deepEqual(requests, ["GET", "POST", "GET"]);
});

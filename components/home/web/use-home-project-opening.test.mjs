import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createJiti } from "jiti";
import { renderHook } from "../../../apps/web/src/hooks/__fixtures__/react-hook-shim.mjs";

const shim = fileURLToPath(new URL("../../../apps/web/src/hooks/__fixtures__/react-hook-shim.mjs", import.meta.url));
const jiti = createJiti(import.meta.url, { tsconfigPaths: true, alias: { react: shim } });
const { useHomeProjectOpening } = await jiti.import("./use-home-project-opening.ts");

const opener = {};
const target = { cwd: "/relay-api", projectRoot: "/relay-api", projectKey: "relay-api" };

function mount(t, freshCwd) {
  const handlers = {
    freshCwd,
    onNewSession: t.mock.fn(),
    onPickFolder: t.mock.fn(),
    onSearch: t.mock.fn(),
    onReturn: t.mock.fn(),
  };
  const hook = renderHook(useHomeProjectOpening, handlers);
  t.after(() => hook.unmount());
  return { hook, handlers };
}

for (const [action, intent] of [["openFolder", "onPickFolder"], ["search", "onSearch"]]) {
  test(`the banner's ${action} cancels a delayed card validation and keeps the new navigation intent`, async (t) => {
    const { hook, handlers } = mount(t, "/current");
    const response = Promise.withResolvers();
    let signal;
    t.mock.method(globalThis, "fetch", (_url, options) => {
      signal = options.signal;
      return response.promise;
    });

    const validation = hook.result.openProject(target.cwd, opener);
    hook.flush();
    assert.equal(hook.result.opening, true);

    hook.result[action](opener);
    hook.flush();
    assert.equal(signal.aborted, true);
    assert.equal(hook.result.opening, false);
    assert.equal(handlers[intent].mock.callCount(), 1);

    // Simulate a fetch that already obtained its response and still resolves
    // even after being aborted. The old project must never start a session.
    response.resolve(Response.json(target));
    await validation;
    hook.flush();
    assert.equal(handlers.onReturn.mock.callCount(), 0);
    assert.equal(handlers.onNewSession.mock.callCount(), 0);
    assert.equal(hook.result.opening, false);
    assert.equal(hook.result.failed, false);
  });
}

test("the banner directory picker resumes the same mounted composer and starts a new one only in a different cwd", (t) => {
  const { hook, handlers } = mount(t, target.cwd);
  hook.result.openFolder(opener);
  const [button, onPicked] = handlers.onPickFolder.mock.calls[0].arguments;
  assert.equal(button, opener);
  onPicked(target);
  assert.equal(handlers.onReturn.mock.callCount(), 1);
  assert.equal(handlers.onNewSession.mock.callCount(), 0, "the draft and attachments stay on the mounted composer");

  const other = { cwd: "/other", projectRoot: "/other", projectKey: "other" };
  hook.result.openFolder(opener);
  handlers.onPickFolder.mock.calls[1].arguments[1](other);
  assert.deepEqual(handlers.onNewSession.mock.calls[0].arguments, [other]);
});

test("a folder picker cannot navigate after the view has been disabled", t => {
  const { hook, handlers } = mount(t, "/current");
  hook.result.openFolder(opener);
  const onPicked = handlers.onPickFolder.mock.calls[0].arguments[1];
  hook.unmount();
  onPicked(target);
  assert.equal(handlers.onReturn.mock.callCount(), 0);
  assert.equal(handlers.onNewSession.mock.callCount(), 0);
});

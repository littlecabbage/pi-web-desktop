import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { openHomeProject } = await jiti.import("./new-session.ts");

const folder = { cwd: "/work/root", projectRoot: "/work/root", projectKey: "root" };

function recordActions() {
  const calls = [];
  return {
    calls,
    actions: {
      resume: () => calls.push("resume"),
      chooseFolder: () => calls.push("choose"),
      start: (target) => calls.push(target),
    },
  };
}

test("opening the same cwd from Home resumes the mounted composer and its draft", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, request) => {
    assert.equal(url, "/api/cwd/validate");
    assert.equal(request.method, "POST");
    assert.deepEqual(JSON.parse(request.body), { cwd: folder.projectRoot });
    return Response.json(folder);
  });
  const { actions, calls } = recordActions();
  await openHomeProject(folder.projectRoot, folder.cwd, actions, new AbortController().signal);
  assert.deepEqual(calls, ["resume"]);
});

test("opening another Home project starts the existing new-session flow with the resolved root and identity", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(folder));
  const { actions, calls } = recordActions();
  await openHomeProject(folder.projectRoot, "/other", actions, new AbortController().signal);
  assert.deepEqual(calls, [folder]);
});

test("a missing project uses the folder picker, while other failures preserve the current workspace", async (t) => {
  const { actions, calls } = recordActions();
  const signal = new AbortController().signal;
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ cwd: folder.cwd, reason: "cwd-missing" }, { status: 400 }),
  );
  await openHomeProject(folder.projectRoot, folder.cwd, actions, signal);
  assert.deepEqual(calls, ["choose"]);

  fetch.mock.mockImplementation(async () => Response.json({ error: "unavailable" }, { status: 500 }));
  await assert.rejects(openHomeProject(folder.projectRoot, folder.cwd, actions, signal));
  assert.deepEqual(calls, ["choose"]);
});

test("a validation that finishes after Home closes cannot switch workspaces", async (t) => {
  const pending = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", () => pending.promise);
  const controller = new AbortController();
  const { actions, calls } = recordActions();
  const opening = openHomeProject(folder.projectRoot, null, actions, controller.signal);
  controller.abort();
  pending.resolve(Response.json(folder));
  await opening;
  assert.deepEqual(calls, []);
});

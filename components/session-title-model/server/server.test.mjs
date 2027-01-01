import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@": process.cwd() }, interopDefault: true });
const { createServerHost } = await jiti.import("../../../apps/server/src/component-host/server.ts");
const { serverComponents } = await jiti.import("../../../apps/server/src/component-host/manifest.generated.ts");
const hostKey = Symbol.for("pi-web-desktop:component-host");
const hostDir = await mkdtemp(join(tmpdir(), "pi-title-host-"));
globalThis[hostKey] = createServerHost(serverComponents, hostDir);
test.after(async () => {
  delete globalThis[hostKey];
  await rm(hostDir, { recursive: true, force: true });
});
const { POST } = await jiti.import("../../../apps/server/src/routes/sessions/auto-name.ts");
const { cacheSessionPath, invalidateSessionPathCache } = await jiti.import("../../../runtime/pi/src/sessions/session-reader.ts");

const id = "title-model-test";
const post = (body) => POST(
  new Request(`http://localhost/api/sessions/${id}/auto-name`, {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
  }),
  { params: Promise.resolve({ id }) },
);

test("refuses malformed title model selections before starting a session", async () => {
  for (const body of [
    "{", null, [], { model: null }, { model: { provider: "other" } }, { model: { id: "m" } },
    { model: { provider: "other", id: "m", baseUrl: "https://untrusted.example" } },
  ]) {
    assert.equal((await post(body)).status, 400);
  }
});

test("auto-name uses only the selected runtime model and keeps the live chat unchanged", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "pi-web-title-model-"));
  const previousDir = process.env.PI_CODING_AGENT_DIR;
  const previousRegistry = globalThis.__piSessions;
  const previousCatalog = globalThis.__piWebProviderModelCatalog;
  process.env.PI_CODING_AGENT_DIR = dir;
  cacheSessionPath(id, join(dir, "session.jsonl"));
  t.after(async () => {
    invalidateSessionPathCache(id);
    globalThis.__piSessions = previousRegistry;
    globalThis.__piWebProviderModelCatalog = previousCatalog;
    if (previousDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousDir;
    await rm(dir, { recursive: true, force: true });
  });

  const chat = { provider: "chat", id: "m", reasoning: true, thinkingLevelMap: { off: null } };
  const title = { provider: "other", id: "m", reasoning: false, baseUrl: "https://configured.example" };
  const choice = { provider: title.provider, id: title.id };
  const models = [chat, title];
  const names = [];
  const requests = [];
  const refreshes = [];
  const inner = {
    sessionManager: { getCwd: () => dir, getSessionName: () => names.at(-1) },
    modelRuntime: {
      refresh: async (options) => { refreshes.push(options); },
      getModels: () => models,
      getModel: (provider, id) => models.find((model) => model.provider === provider && model.id === id),
      getAvailable: async () => models,
    },
    agent: {
      state: { model: chat, thinkingLevel: "high", messages: [{ role: "user", content: "Name this chat" }] },
      getApiKey: async (provider) => `key-for-${provider}`,
      streamFunction(model, context, options) {
        requests.push({ model, context, options });
        return { result: async () => ({ stopReason: "stop", content: [{ type: "text", text: "New title" }] }) };
      },
    },
    setSessionName: (name) => names.push(name),
  };
  globalThis.__piSessions = new Map([[id, { inner, isAlive: () => true }]]);

  assert.equal((await post()).status, 200);
  assert.equal(requests[0].model, chat);
  assert.equal(refreshes.length, 0);

  const result = await post({ model: choice });
  assert.equal(result.status, 200);
  assert.equal((await result.json()).title, "New title");
  assert.equal(requests[1].model, title);
  assert.equal(requests[1].options.apiKey, "key-for-other");
  assert.equal(requests[1].options.maxTokens, 256);
  assert.equal(requests[1].options.reasoning, undefined);
  assert.equal(refreshes[0].allowNetwork, false);
  assert.deepEqual(refreshes[0].providers, ["other"]);
  assert.equal(inner.agent.state.model, chat);
  assert.equal(inner.agent.state.thinkingLevel, "high");

  // A signed-out model can still be registered, but must not receive text.
  inner.modelRuntime.getAvailable = async () => [chat];
  const unavailable = await post({ model: choice });
  assert.equal(unavailable.status, 400);
  assert.equal((await unavailable.json()).code, "TITLE_MODEL_UNAVAILABLE");
  inner.modelRuntime.getAvailable = async () => models;

  // Disabling a model in Settings must affect the next title even on a live session.
  await writeFile(join(dir, "settings.json"), JSON.stringify({ enabledModels: ["chat/*"] }));
  for (const model of [choice, { provider: "unknown", id: "m" }]) {
    const response = await post({ model });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, "TITLE_MODEL_UNAVAILABLE");
  }
  // A deferred-only scope must not become an unrestricted list or send the
  // transcript using an extension definition remembered from a different session.
  const deferred = { provider: "extension", id: "m" };
  globalThis.__piWebProviderModelCatalog = new Map([[deferred.provider, [deferred]]]);
  await writeFile(join(dir, "settings.json"), JSON.stringify({ enabledModels: ["extension/*"] }));
  assert.equal((await post({ model: choice })).status, 400);
  assert.equal((await post({ model: deferred })).status, 400);
  assert.equal(requests.length, 2);
  assert.deepEqual(names, ["New title", "New title"]);
});

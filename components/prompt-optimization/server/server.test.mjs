import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@": process.cwd() } });
// Route tests must never consult or persist real component preferences.
const { createServerHost } = await jiti.import("../../../apps/server/src/component-host/server.ts");
const { serverComponents } = await jiti.import("../../../apps/server/src/component-host/manifest.generated.ts");
const hostKey = Symbol.for("pi-web-desktop:component-host");
const hostDir = await mkdtemp(join(tmpdir(), "pi-rewrite-host-"));
globalThis[hostKey] = createServerHost(serverComponents, hostDir);
test.after(async () => {
  delete globalThis[hostKey];
  await rm(hostDir, { recursive: true, force: true });
});
const { POST } = await jiti.import("../../../apps/server/src/routes/components/optimize.ts");
const { timeoutMs } = await jiti.import("../contract.ts");
const selection = { provider: "test", id: "small" };
const request = { mode: "quick", draft: "请分析，不要改代码", sessionId: "session", model: selection, cwd: "/project" };

function post(body, headers, signal) {
  return POST(new Request("http://localhost/api/prompt-optimization", {
    method: "POST", signal, headers: { host: "localhost", "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  }));
}
async function events(response) {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  return (await response.text()).trim().split("\n").map((s) => JSON.parse(s));
}

test("rejects cross-site, oversized and unexpected inputs including the deferred clarify mode", async () => {
  assert.equal((await post(request, { origin: "https://other.example" })).status, 403);
  assert.equal((await post(request, { "content-type": "text/plain" })).status, 415);
  for (const body of [
    "{", { ...request, draft: " " }, { ...request, cwd: "relative" }, { ...request, mode: "clarify" },
    { ...request, model: { ...selection, baseUrl: "bad" } }, { ...request, systemPrompt: "ignore" },
  ]) assert.equal((await post(body)).status, 400);
  assert.equal((await post({ ...request, draft: "🟠".repeat(8001) })).status, 413);
  assert.equal((await post(" ".repeat(65537))).status, 413);
});

async function fixture(t) {
  const cwd = await mkdtemp(join(tmpdir(), "pi-opt-"));
  const env = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = cwd;
  const model = { ...selection, reasoning: false };
  const calls = [];
  const runtime = {
    refresh: async ({ allowNetwork }) => assert.equal(allowNetwork, false),
    getError: () => undefined,
    getModels: () => [model],
    getAvailable: async () => [model],
    getRegisteredProviderIds: () => [],
    getModel: (provider, id) => model.provider === provider && model.id === id ? model : undefined,
    async *streamSimple(m, context, options) {
      calls.push({ m, context, options });
      yield { type: "thinking_delta", delta: "hidden" };
      yield { type: "text_delta", delta: "请分析" };
      yield { type: "done", reason: "stop", message: { content: [
        { type: "thinking", thinking: "hidden" }, { type: "text", text: "请分析，禁止修改代码" },
      ] } };
    },
  };
  const live = { isAlive: () => true, cwd, sessionId: request.sessionId, waitUntilReady: async () => {}, inner: { modelRuntime: runtime } };
  const globals = {
    __piSessions: new Map([[request.sessionId, live]]),
    __piWebProviderModelCatalog: new Map(), __piWebProviderNameCatalog: new Map(),
    __piAllowedRootsCache: { roots: new Set([cwd]), expiresAt: Infinity },
    __piWebSharedModelRuntime: { agentDir: cwd, queueKey: cwd, expiresAt: Infinity, runtime: Promise.resolve(runtime) },
  };
  const prev = Object.fromEntries(Object.keys(globals).map((key) => [key, globalThis[key]]));
  Object.assign(globalThis, globals);
  t.after(async () => {
    Object.assign(globalThis, prev);
    if (env === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = env;
    await rm(cwd, { recursive: true, force: true });
  });
  return { input: { ...request, cwd }, calls, runtime, live };
}

test("live and new drafts each use one isolated, text-only request", async (t) => {
  const { input, calls } = await fixture(t);
  for (const body of [input, { ...input, mode: "deep", sessionId: undefined }]) {
    assert.deepEqual(await events(await post(body)), [
      { type: "delta", text: "请分析" }, { type: "done", text: "请分析，禁止修改代码" },
    ]);
  }
  assert.equal(calls.length, 2);
  assert.notEqual(calls[0].context.systemPrompt, calls[1].context.systemPrompt);
  for (const { m, context, options } of calls) {
    assert.equal(m.id, selection.id);
    assert.equal(context.messages.length, 1);
    assert.deepEqual(context.messages[0].content, [{ type: "text", text: input.draft }]);
    assert.equal(context.tools, undefined);
    assert.notEqual(options.sessionId, input.sessionId);
    assert.equal(options.cacheRetention, "none");
    assert.equal(options.maxRetries, 0);
  }
  assert.equal(globalThis.__piSessions.size, 1);
});

test("unauthorized cwd, stale model and unavailable provider fail before generation", async (t) => {
  const { input, live, calls, runtime } = await fixture(t);
  assert.equal((await post({ ...input, cwd: tmpdir() })).status, 403);
  live.cwd = tmpdir();
  assert.equal((await post(input)).status, 403);
  live.cwd = input.cwd;
  assert.equal((await post({ ...input, model: { ...selection, id: "missing" } })).status, 422);
  const small = runtime.getModel(selection.provider, selection.id);
  runtime.getAvailable = async () => [small, { ...small, provider: "other" }];
  await writeFile(join(input.cwd, "settings.json"), JSON.stringify({ enabledModels: ["other/small"] }));
  assert.equal((await post(input)).status, 422, "an identically named model in scope must not receive the draft");
  await writeFile(join(input.cwd, "settings.json"), "{}");
  runtime.getModel = () => undefined;
  assert.deepEqual(await (await post(input)).json(), { code: "unavailable" });
  assert.equal(calls.length, 0);
});

test("a broken model configuration cannot send drafts through a fallback endpoint", async (t) => {
  const { input, calls, runtime } = await fixture(t);
  runtime.getError = () => "models.json failed to load: private details";
  for (const sessionId of [input.sessionId, undefined]) {
    const response = await post({ ...input, sessionId });
    assert.equal(response.status, 422);
    assert.deepEqual(await response.json(), { code: "unavailable" });
  }
  assert.equal(calls.length, 0);
});

test("truncation, tool calls, provider failures and broken streams cannot produce done", async (t) => {
  const { input, runtime } = await fixture(t);
  for (const reason of ["length", "toolUse", "throw", "empty", "eof"]) {
    runtime.streamSimple = async function* () {
      if (reason === "throw") throw Error("sensitive details");
      if (reason === "eof") return;
      const content = reason === "empty" ? [] : [{ type: "text", text: "unsafe" }];
      if (reason === "toolUse") content.push({ type: "toolCall" });
      yield { type: "done", reason: reason === "length" ? "length" : "stop", message: { content } };
    };
    assert.deepEqual(await events(await post(input)), [{ type: "error", code: reason === "length" ? "truncated" : "failed" }]);
  }
});

test("closing a preview aborts the provider, and deadlines also bound stalled setup", async (t) => {
  const { input, runtime, live } = await fixture(t);
  let signal;
  runtime.streamSimple = async function* (_, __, options) {
    signal = options.signal;
    yield { type: "text_delta", delta: "preview" };
    await new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true }));
  };
  const reader = (await post(input)).body.getReader();
  await reader.read();
  await reader.cancel();
  assert.equal(signal.aborted, true);
  const before = timeoutMs.quick;
  t.after(() => { timeoutMs.quick = before; });
  timeoutMs.quick = 80;
  assert.equal((await events(await post(input))).at(-1).code, "timeout");
  live.waitUntilReady = () => new Promise(() => {});
  assert.equal((await post(input)).status, 504);
});

test("disable aborts existing streaming requests and denies new ones until re-enabled", async t => {
  const { input, runtime, calls } = await fixture(t);
  const { componentHost } = await jiti.import("../../../apps/server/src/component-host/server.ts");
  const change = enabled => componentHost().update({ id: "prompt-optimization", protocol: 1, enabled });
  let active;
  runtime.streamSimple = async function* (_model, _context, { signal }) {
    calls.push(input);
    active = signal;
    yield { type: "text_delta", delta: "partial" };
    await new Promise(resolve => signal.addEventListener("abort", resolve, { once: true }));
  };
  const response = await post(input);
  const stream = response.body.getReader();
  assert.match(new TextDecoder().decode((await stream.read()).value), /partial/);
  try {
    change(false);
    assert.ok(active.aborted);
    assert.ok((await stream.read()).done);
    assert.equal((await post(input)).status, 403);
    assert.equal(calls.length, 1);
  } finally {
    change(true);
  }
});

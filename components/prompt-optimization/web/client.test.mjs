import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { parsePreference, readPreference, savePreference } = await jiti.import("./preference.ts");
const { disposition, isCommand, rewrite } = await jiti.import("./client.ts");

test("per-mode choices are independent and never turn an invalid provider into a fallback", () => {
  const map = new Map();
  const storage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
  const read = (mode) => parsePreference(readPreference(mode, storage));
  for (const mode of ["quick", "deep", "clarify"]) {
    assert.equal(read(mode), null);
    assert.ok(savePreference(mode, { provider: "local", id: mode }, storage));
  }
  assert.ok(savePreference("quick", null, storage));
  assert.equal(read("quick"), null);
  assert.deepEqual(read("deep"), { provider: "local", id: "deep" });
  assert.deepEqual(read("clarify"), { provider: "local", id: "clarify" });
  for (const value of ["", "null", "{}", "{", '{"provider":"p","id":"x","key":"k"}']) {
    assert.equal(parsePreference(value), "invalid");
  }
  assert.equal(savePreference("deep", null, null), false);
  assert.equal(parsePreference(readPreference("quick", null)), "invalid");
  assert.equal(savePreference("deep", null, { removeItem() { throw Error(); } }), false);
});

test("commands are excluded and literal changes force review", () => {
  for (const text of [" !cat", "!!date", "/mcp", "/compact x", "/skill:edit", "/do a"]) {
    assert.ok(isCommand(text, [{ name: "do" }]));
  }
  assert.equal(isCommand("/Users/me/project 只读"), false);
  const quick = { mode: "quick", draft: "能帮我看下吗" };
  assert.equal(disposition(quick, "请检查。"), "apply");
  assert.equal(disposition({ ...quick, mode: "deep" }, "请检查。"), "review");
  assert.equal(disposition(quick, "能帮我看下吗 "), "unchanged");
  for (const text of ["!pwd", "/compact", "/do", "/unloaded arg", " "]) {
    assert.equal(disposition(quick, text, [{ name: "do" }]), "failed");
  }
  for (const detail of ["5 秒", "-20%", "`--flag`", "/tmp/a", "src/a.ts", "npm test", "https://example.com"]) {
    assert.equal(disposition({ ...quick, draft: "保留 " + detail }, "请检查。"), "review", detail);
  }
});

test("UTF-8 splits, missing terminal events and untrusted errors cannot apply a partial result", async (t) => {
  const preview = [];
  const mock = t.mock.method(globalThis, "fetch");
  const run = (data) => {
    const bytes = new TextEncoder().encode(data);
    const stream = new ReadableStream({
      start(controller) {
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
        controller.close();
      },
    });
    mock.mock.mockImplementation(async () => new Response(stream, { headers: { "Content-Type": "application/x-ndjson" } }));
    return rewrite({}, new AbortController().signal, (text) => preview.push(text));
  };
  const delta = '{"type":"delta","text":"🟢草稿"}\n';
  assert.deepEqual(await run(delta + '{"type":"done","text":"最终稿"}\n'), { type: "done", text: "最终稿" });
  assert.deepEqual(preview, ["🟢草稿"]);
  assert.deepEqual(await run('{"type":"done","text":"first"}\n{"type":"done","text":"last"}\n'), { type: "error", code: "failed" });
  for (const tail of ["", "invalid\n", '{"type":"done","text":""}\n', '{"type":"error","code":"secret"}\n']) {
    assert.deepEqual(await run(delta + tail), { type: "error", code: "failed" });
  }
});

test("a done event needs a clean EOF and cancellation must not start another request", async (t) => {
  const controller = new AbortController();
  const calls = t.mock.method(globalThis, "fetch", async () => {
    const stream = new ReadableStream({
      start(output) {
        output.enqueue(new TextEncoder().encode('{"type":"done","text":"draft"}\n'));
      },
      pull(output) {
        output.error(new Error("connection closed"));
      },
    });
    return new Response(stream, { headers: { "Content-Type": "application/x-ndjson" } });
  });
  const run = () => rewrite({}, controller.signal, () => {});
  assert.deepEqual(await run(), { type: "error", code: "failed" });
  controller.abort();
  assert.deepEqual(await run(), { type: "error", code: "failed" });
  assert.equal(calls.mock.callCount(), 1);
});

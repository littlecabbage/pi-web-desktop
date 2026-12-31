import assert from "node:assert/strict";
import { test } from "node:test";
import { apiFetch, apiPath, openEvents, readNdjson, postJson } from "./client.ts";

test("all browser transports share a same-origin path prefix without changing the native Response", async t => {
  const before = globalThis.window;
  const events = globalThis.EventSource;
  t.after(() => {
    if (before === undefined) delete globalThis.window;
    else globalThis.window = before;
    if (events === undefined) delete globalThis.EventSource;
    else globalThis.EventSource = events;
  });
  const url = "/api/files/%2F%2Fhost/%23.txt?type=download";
  const response = new Response("bytes", { status: 206 });
  const fetch = t.mock.method(globalThis, "fetch", async () => response);
  globalThis.EventSource = class { constructor(url) { this.url = url; } };
  assert.equal(apiPath(url), url);
  globalThis.window = { piWebApiPrefix: "/local/probe" };
  assert.equal(await apiFetch(url), response);
  assert.equal(fetch.mock.calls[0].arguments[0], "/local/probe" + url);
  assert.equal(openEvents("/api/agent/a/events").url, "/local/probe/api/agent/a/events");
  assert.equal(apiPath("/assets/mark.svg"), "/assets/mark.svg");
  for (const prefix of ["//outside.invalid", "https://outside.invalid", "/../api", "/a\\b", "/x?y", "/%2e%2e"]) {
    window.piWebApiPrefix = prefix;
    assert.equal(apiPath(url), url);
  }
});

test("aborted requests do not start and transport errors never replay a mutation", async t => {
  const dropped = new TypeError("socket closed");
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw dropped; });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(postJson("/api/test", {}, controller.signal), { name: "AbortError" });
  assert.equal(fetch.mock.callCount(), 0);
  await assert.rejects(postJson("/api/test", { type: "send" }), error => error === dropped);
  assert.equal(fetch.mock.callCount(), 1);
  const init = fetch.mock.calls[0].arguments[1];
  assert.deepEqual([init.method, init.headers["Content-Type"], init.body], ["POST", "application/json", '{"type":"send"}']);
});

test("a split multibyte stream is readable but a partial final line fails", async () => {
  const rows = [];
  const text = new TextEncoder().encode('{"text":"文本"}\n{"type":"done"}');
  const body = new ReadableStream({
    start(source) {
      for (const x of text) source.enqueue(Uint8Array.of(x));
      source.close();
    },
  });
  await assert.rejects(async () => {
    for await (const row of readNdjson(body, new AbortController().signal)) rows.push(row);
  }, SyntaxError);
  assert.deepEqual(rows, [{ text: "文本" }]);
  assert.equal(body.locked, false);
});

test("cancelling an idle stream releases the reader without waiting for a byte", async () => {
  const controller = new AbortController();
  let cancelled = 0;
  const body = new ReadableStream({ cancel() { cancelled++; } });
  const line = readNdjson(body, controller.signal).next();
  controller.abort();
  await assert.rejects(line, { name: "AbortError" });
  assert.equal(cancelled, 1);
  assert.equal(body.locked, false);
});

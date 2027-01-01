import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, {
  interopDefault: true,
  moduleCache: false,
});
const { AgentCommandError, isPromptRejectedError, sendAgentCommand } = await jiti.import("./agent-client.ts");

test("agent command HTTP rejections are distinguishable from transport failures", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  globalThis.fetch = async () => new Response(
    JSON.stringify({
      error: "Authentication failed",
      code: "prompt_rejected",
      accepted: false,
    }),
    { status: 500, headers: { "Content-Type": "application/json" } },
  );

  await assert.rejects(
    sendAgentCommand("session-id", { type: "prompt", message: "hello" }),
    (error) => {
      assert.equal(error instanceof AgentCommandError, true);
      assert.equal(error.status, 500);
      assert.equal(error.message, "Authentication failed");
      assert.equal(error.code, "prompt_rejected");
      assert.equal(error.accepted, false);
      assert.equal(isPromptRejectedError(error), true);
      return true;
    },
  );

  const transportError = new TypeError("connection reset");
  globalThis.fetch = async () => {
    throw transportError;
  };

  await assert.rejects(
    sendAgentCommand("session-id", { type: "prompt", message: "hello" }),
    (error) => {
      assert.equal(error, transportError);
      assert.equal(error instanceof AgentCommandError, false);
      assert.equal(isPromptRejectedError(error), false);
      return true;
    },
  );
});

test("a prompt refused for a missing folder carries the folder (#1422)", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  const { cwdMissingError, cwdMissingBody, missingCwdFromBody } = await jiti.import("../../../../packages/contracts/src/missing-cwd.ts");
  const refusal = cwdMissingError("/old/app");
  assert.equal(refusal.message, "Directory does not exist: /old/app");
  // The route reads the thrown error by its fields, never its class.
  assert.equal(missingCwdFromBody(refusal), "/old/app");
  assert.equal(missingCwdFromBody(new Error("Directory does not exist: /old/app")), null);
  // The body the route answers with: the typed fields beside prompt_rejected.
  globalThis.fetch = async () => Response.json(
    { ...cwdMissingBody(refusal.cwd), code: "prompt_rejected", accepted: false },
    { status: 500 },
  );
  await assert.rejects(
    sendAgentCommand("session-id", { type: "prompt", message: "hello" }),
    (error) => {
      assert.equal(error.missingCwd, "/old/app");
      assert.equal(isPromptRejectedError(error), true);
      return true;
    },
  );

  // Any other refusal names no folder, even with a cwd field or the same text.
  globalThis.fetch = async () => Response.json(
    { error: "Directory does not exist: /old/app", cwd: "/old/app", code: "prompt_rejected", accepted: false },
    { status: 500 },
  );
  await assert.rejects(
    sendAgentCommand("session-id", { type: "prompt", message: "hello" }),
    (error) => error.missingCwd === undefined,
  );
  assert.equal(missingCwdFromBody({ reason: "cwd-missing", cwd: "" }), null);
  assert.equal(missingCwdFromBody(null), null);
});

test("only an explicit negative prompt acknowledgement is definitive", () => {
  assert.equal(
    isPromptRejectedError(new AgentCommandError("proxy failure", 502)),
    false,
  );
  assert.equal(
    isPromptRejectedError(new AgentCommandError("generic API failure", 500, "internal_error", false)),
    false,
  );
  // A proxy may have answered after the prompt got through.
  assert.equal(isPromptRejectedError(new AgentCommandError("HTTP 401", 401)), false);
});

test("missing, truncated and ambiguous acknowledgements are not an instruction to retry", async t => {
  const send = t.mock.method(globalThis, "fetch");
  const received = { code: "prompt_rejected", accepted: true, error: "accepted then failed" };
  const responses = [
    new Response("proxy error", { status: 502 }),
    new Response('{"success":'),
    Response.json(null),
    Response.json({}),
    Response.json(received, { status: 409 }),
  ];
  for (const response of responses) {
    send.mock.mockImplementation(async () => response);
    await assert.rejects(sendAgentCommand("example", { type: "prompt" }), error => {
      assert.equal(error.status, response.status);
      assert.equal(isPromptRejectedError(error), false);
      return true;
    });
  }
  assert.equal(send.mock.callCount(), responses.length);
});

test("a cancelled command preserves cancellation while consuming the response body", async t => {
  const abort = new DOMException("cancelled", "AbortError");
  t.mock.method(globalThis, "fetch", async () => ({
    ok: true, status: 200, json: async () => { throw abort; },
  }));
  await assert.rejects(sendAgentCommand("example", { type: "prompt" }), error => error === abort);
});

import assert from "node:assert/strict";
import test from "node:test";
import { createAgentSessions } from "../src/agent/sessions.ts";

test("a startup dialog can be answered while the first command is pending", { timeout: 2000 }, async () => {
  const answer = Promise.withResolvers();
  const requested = Promise.withResolvers();
  const session = {
    state: async () => ({ model: { provider: "test", id: "local" }, thinkingLevel: "low" }),
    async submit(command) {
      if (command.type === "extension_ui_response") {
        answer.resolve(command.confirmed);
        return null;
      }
      requested.resolve();
      return answer.promise;
    },
    events: () => "listening",
  };
  const sessions = createAgentSessions({
    create: async () => ({ sessionId: "real", session }),
    live: id => id === "real" ? session : undefined,
  });
  const first = sessions.create("/project", {}, { type: "ensure_session" });
  assert.deepEqual(await first, {
    sessionId: "real", model: { provider: "test", modelId: "local" }, thinkingLevel: "low", data: null,
  });
  const pending = sessions.submit("real", { type: "prompt", message: "test" });
  await requested.promise;
  const stream = await sessions.subscribe("real", new AbortController().signal);
  assert.equal(await stream.source, "listening");
  await sessions.submit("real", { type: "extension_ui_response", confirmed: true });
  assert.deepEqual(await pending, { data: true });
});

test("cancelling while looking up the file avoids startup, and a lease never opens one", async () => {
  const pending = Promise.withResolvers();
  const sessions = createAgentSessions({
    live: () => undefined,
    resolvePath: () => pending.promise,
    resume: () => assert.fail("unexpected session start"),
    subagentsActive: () => true,
  });
  const page = new AbortController();
  const result = sessions.subscribe("cold", page.signal);
  page.abort();
  pending.resolve("/project/session.jsonl");
  assert.deepEqual(await result, { kind: "cancelled" });
  assert.equal(await sessions.state("cold"), undefined);
  assert.deepEqual(sessions.renew("cold"), { running: false, awaitingInput: false, subagentsActive: true });
});

test("Stop goes straight to the active run while a command is waiting", { timeout: 2000 }, async () => {
  const pending = Promise.withResolvers();
  const seen = [];
  const sessions = createAgentSessions({
    live: () => ({
      submit(command) {
        seen.push(command.type);
        return pending.promise;
      },
      async stop(type) {
        seen.push(type);
        pending.resolve("stopped");
        return null;
      },
    }),
  });
  const running = sessions.submit("opened", { type: "bash" });
  assert.deepEqual(await sessions.submit("opened", { type: "abort_bash" }), { data: null });
  assert.deepEqual(await running, { data: "stopped" });
  assert.deepEqual(seen, ["bash", "abort_bash"]);
});

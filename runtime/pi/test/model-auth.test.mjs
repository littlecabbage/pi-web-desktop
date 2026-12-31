import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { saveProviderApiKey } from "../src/models/credentials.ts";
import { answerProviderLogin, loginWithOAuth } from "../src/models/oauth.ts";

const agentDir = await mkdtemp(join(tmpdir(), "pi-model-auth-"));
process.env.PI_CODING_AGENT_DIR = agentDir;
after(() => rm(agentDir, { recursive: true, force: true }));

test("a device login keeps notices distinct from progress and ignores late provider callbacks", async () => {
  const events = [];
  let late;
  const runtime = {
    async login(provider, kind, { notify }) {
      assert.equal(provider, "demo");
      assert.equal(kind, "oauth");
      notify({ type: "info", message: "Terms", links: [{ url: "https://example.invalid/terms" }] });
      notify({ type: "device_code", userCode: "user-code", verificationUri: "https://example.invalid" });
      notify({ type: "progress", message: "Waiting" });
      late = notify;
      return { type: "oauth", access: "private" };
    },
  };
  await loginWithOAuth(runtime, "demo", new AbortController().signal, (event) => events.push(event));
  late({ type: "auth_url", url: "https://example.invalid/late" });
  late({ type: "progress", message: "late" });
  assert.deepEqual(events, [
    { type: "info", message: "Terms", links: [{ url: "https://example.invalid/terms", label: null }] },
    { type: "device_code", userCode: "user-code", verificationUri: "https://example.invalid", intervalSeconds: null, expiresInSeconds: null },
    { type: "progress", message: "Waiting" },
  ]);
});

test("a cancelled prompt cannot be answered later and a parallel login stays usable", async () => {
  const runtime = {
    async login(_provider, _kind, { prompt }) {
      return prompt({ type: "text", message: "code" });
    },
  };
  const tokens = [];
  const start = (signal) => loginWithOAuth(runtime, "demo", signal, (event) => tokens.push(event.token));
  const controller = new AbortController();
  const first = start(controller.signal);
  const second = start(new AbortController().signal);
  controller.abort();
  await assert.rejects(first, /Login cancelled/);
  assert.equal(answerProviderLogin("demo", tokens[0], "old"), "not_found");
  assert.equal(answerProviderLogin("demo", tokens[1], "new"), "accepted");
  await second;
  await assert.rejects(start(controller.signal), { name: "AbortError" });
  assert.equal(tokens.length, 2);
});

test("a browser redirect can cancel just the paste prompt while the login continues", async () => {
  const events = [];
  const runtime = {
    async login(_provider, _kind, { prompt, notify }) {
      const redirect = new AbortController();
      notify({ type: "auth_url", url: "https://example.invalid" });
      const input = prompt({ type: "manual_code", signal: redirect.signal, message: "Paste" });
      redirect.abort();
      await assert.rejects(input, /Login cancelled/);
      assert.equal(answerProviderLogin("demo", events[0].token, "stale"), "not_found");
      notify({ type: "progress", message: "Finishing" });
    },
  };
  await loginWithOAuth(runtime, "demo", new AbortController().signal, (event) => events.push(event));
  assert.equal(events[0].token, events[1].token);
  assert.equal(events[2].message, "Finishing");
});

test("a cancelled API-key prompt cannot overwrite a stored credential", async () => {
  const path = join(agentDir, "auth.json");
  const original = JSON.stringify({ demo: { type: "oauth", access: "existing" } });
  await writeFile(path, original);
  const controller = new AbortController();
  const apiKey = {
    async login({ prompt }) {
      const key = await prompt({ type: "secret", message: "key" });
      controller.abort();
      return { type: "api_key", key };
    },
  };
  const runtime = { getProvider: () => ({ auth: { apiKey } }) };
  await assert.rejects(saveProviderApiKey(runtime, "demo", "new", null, controller.signal), { name: "AbortError" });
  assert.equal(await readFile(path, "utf8"), original);
});

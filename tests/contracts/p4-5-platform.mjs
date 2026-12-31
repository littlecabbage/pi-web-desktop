// node tests/contracts/p4-5-platform.mjs <installed Next CLI> <installed service> [--platform-only]
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { testEnvironment, withProductionCli } from "../production-cli.mjs";
import { withService } from "./standalone-server.mjs";
import { events, nextEvent, until } from "./p4-4-client.mjs";

const [installed, service] = process.argv.slice(2, 4).map(dir => realpathSync(dir));
const platformOnly = process.argv.includes("--platform-only");
const directory = resolve(import.meta.dirname, "../../test-results/p4-5");
mkdirSync(directory, { recursive: true });
const artifacts = mkdtempSync(join(directory, "run-"));
const log = createWriteStream(join(artifacts, "server.log"));
const tmp = realpathSync(mkdtempSync(join(tmpdir(), "pi-platform-")));
const report = { node: process.version, platformOnly, warmups: 1, samples: 30, checks: [], results: {} };
const model = { provider: "fixture", id: "local" };
const releases = [];
const calls = [];
const server = createServer(async (request, response) => {
  if (request.url === "/release") {
    releases.push(Date.now());
    response.writeHead(200, { "Content-Type": "application/json" });
    return response.end(JSON.stringify({ tag_name: "v40.0.0", prerelease: releases.length <= 2 }));
  }
  if (request.url !== "/v1/chat/completions") return response.writeHead(404).end();
  let input = "";
  for await (const chunk of request) input += chunk;
  const body = JSON.parse(input);
  const start = performance.now();
  await delay(5);
  const frame = (delta, finish_reason) => "data: " + JSON.stringify({
    id: "local", model: body.model, object: "chat.completion.chunk",
    choices: [{ index: 0, delta, finish_reason }],
  }) + "\n\n";
  calls.push(performance.now() - start);
  response.writeHead(200, { "Content-Type": "text/event-stream" });
  response.write(frame({ role: "assistant", content: "Edited" }, null));
  response.end(frame({}, "stop") + "data: [DONE]\n\n");
});
const oauth = "fixture-login";
const code = "local-code-do-not-echo";
const read = path => JSON.parse(readFileSync(path, "utf8"));

function seed(name, origin) {
  const home = join(tmp, name);
  const cwd = join(home, "project");
  const agent = join(home, "agent");
  const agentFile = file => join(agent, file);
  mkdirSync(join(cwd, ".pi/extensions"), { recursive: true });
  mkdirSync(agentFile("sessions/demo"), { recursive: true });
  mkdirSync(agentFile("extensions"));
  writeFileSync(agentFile("settings.json"), JSON.stringify({ queueMode: "all", showCacheMissNotices: true }));
  const header = { type: "session", version: 3, id: "platform", timestamp: "2026-08-23T00:00:00.000Z", cwd };
  writeFileSync(agentFile("sessions/demo/2026-08-23T00-00-00-000Z_platform.jsonl"), [
    header, { type: "message", id: "u", parentId: null, timestamp: header.timestamp, message: { role: "user", content: "Local task" } },
  ].map(v => JSON.stringify(v)).join("\n") + "\n");
  writeFileSync(agentFile("models.json"), JSON.stringify({ providers: {
    fixture: { baseUrl: origin + "/v1", api: "openai-completions", apiKey: "local", models: [{ id: "local", name: "Local" }] },
  } }));
  writeFileSync(agentFile("extensions/login.js"), 'export default function (pi) { pi.registerProvider("fixture-login", {' +
    'baseUrl: "' + origin + '/v1", api: "openai-completions", apiKey: "TEST_KEY",' +
    'oauth: { name: "Local sign-in", async login(callbacks) { callbacks.onAuth({url: "' + origin + '/login"});' +
    'const access = await callbacks.onManualCodeInput(); return { access, refresh: "fixture", expires: Date.now() + 120000 }; },' +
    'async refreshToken(value) { return value; }, getApiKey(value) { return value.access; } },' +
    'models: [{ id: "secondary", name: "Secondary", reasoning: false, input: ["text"],' +
    'cost: {input:0, output:0, cacheRead:0, cacheWrite:0}, contextWindow: 4000, maxTokens: 128 }] }); }');
  const marker = join(home, "untrusted");
  const mark = 'import { writeFileSync } from "node:fs"; writeFileSync(' + JSON.stringify(marker) + ', "executed");';
  writeFileSync(join(cwd, ".pi/extensions/block.js"), mark + "export default function() {}");
  writeFileSync(join(cwd, ".pi/mcp.json"), JSON.stringify({ mcpServers: {
    private: { command: process.execPath, args: ["--input-type=module", "-e", mark], env: { PROBE: "!touch " + marker } },
  } }));
  const mcp = join(home, "mcp.mjs");
  const counter = join(home, "started");
  writeFileSync(mcp, 'import { writeFileSync } from "node:fs"; writeFileSync(' + JSON.stringify(counter) +
    ', String(process.pid)); await import(' + JSON.stringify(new URL("../../lib/__fixtures__/mcp-env-server.mjs", import.meta.url)) + ");");
  writeFileSync(agentFile("mcp.json"), JSON.stringify({ mcpServers: {
    probe: { command: process.execPath, args: [mcp] },
  } }));
  return { name, home, cwd, agentFile, marker, counter };
}

function client(base, fixture) {
  const query = "?cwd=" + encodeURIComponent(fixture.cwd);
  async function json(path, body, method = body ? "POST" : "GET", status = 200) {
    const response = await fetch(base + "/api/" + path, {
      method, signal: AbortSignal.timeout(20000), redirect: "error",
      ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    const text = await response.text();
    assert.ok(!text.includes(code), "Credential echoed");
    assert.equal(response.status, status, path + " " + response.status + ": " + text.slice(0, 150));
    return JSON.parse(text);
  }
  return { ...fixture, base, query, json };
}

async function auth({ base, json, cwd, query, agentFile }) {
  const path = "auth/login/";
  async function start() {
    const stream = events(base + "/api/" + path + oauth, AbortSignal.timeout(15000));
    const auth = await nextEvent(stream);
    assert.equal(auth.type, "auth");
    const prompt = await nextEvent(stream);
    assert.equal(prompt.type, "prompt_request");
    assert.equal(auth.token, prompt.token);
    return { token: auth.token, stream };
  }
  const abandoned = await start();
  await abandoned.stream.return();
  // A wrong provider cannot consume a token. Wait for disconnect cleanup.
  await until(async () => {
    const result = await fetch(base + "/api/" + path + "other", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: abandoned.token, code }),
    });
    await result.text();
    return result.status === 404;
  }, "Abandoned login remained active");
  await json(path + oauth, { token: abandoned.token, code }, "POST", 404);
  const { token, stream } = await start();
  await json(path + "other", { token, code }, "POST", 400);
  await json(path + oauth, { token, code });
  assert.equal((await nextEvent(stream)).type, "success");
  assert.equal((await stream.next()).done, true);
  await json(path + oauth, { token, code }, "POST", 404);
  assert.equal(read(agentFile("auth.json"))[oauth].access, code);
  await json("auth/providers");
  for (const [provider, modelId] of [[oauth, "secondary"], ["fixture", "local"]]) {
    await json("models/default", { provider, modelId, cwd }, "PUT");
    assert.deepEqual((await json("models" + query)).defaultModel, { provider, modelId });
  }
  await json("auth/logout/" + oauth, {});
  assert.ok(!read(agentFile("auth.json"))[oauth]);
  report.checks.push("OAuth abort, re-login, scoped token, model switch and logout");
}

async function settings({ json, agentFile, cwd, query, marker, counter }) {
  assert.equal((await json("queue-modes")).steeringMode, "all");
  await json("queue-modes", { steeringMode: "one-at-a-time", followUpMode: "all" }, "PUT");
  assert.equal((await json("notices")).notices.cacheMisses, true);
  await json("notices", { key: "cacheWarming", shown: false }, "PUT");
  const saved = read(agentFile("settings.json"));
  assert.equal(saved.showCacheMissNotices, undefined);
  assert.equal(saved.queueMode, undefined);
  assert.equal(saved.notices.cacheWarming, false);
  await json("http-proxy", {}, "PUT", 400);
  const proxy = await json("http-proxy", { enabled: true, httpProxy: "http://test:temporary@127.0.0.1:9" }, "PUT");
  assert.equal(proxy.displayAddress, "http://127.0.0.1:9");
  assert.ok(!JSON.stringify(await json("http-proxy")).includes("temporary"));
  await json("http-proxy", { enabled: false }, "PUT");
  const trust = await json("project-trust" + query);
  assert.equal(trust.trusted, false);
  assert.equal(trust.requiresTrust, true);
  assert.ok(!existsSync(counter));
  assert.equal((await json("mcp/test", { name: "probe", scope: "global", cwd })).result.state, "connected");
  assert.ok(existsSync(counter));
  assert.ok(!existsSync(marker));
  report.checks.push("legacy notices and queue, masked proxy, untrusted project and explicit MCP test");
}

async function notifications({ json, agentFile }) {
  const { publicKey } = await json("push/config");
  const state = () => read(agentFile("pi-web-desktop-push.json"));
  assert.equal(state().vapidKeys.publicKey, publicKey);
  const subscription = { endpoint: "https://127.0.0.1:9/test", keys: { auth: "temporary", p256dh: "temporary" } };
  for (const turnComplete of [false, true]) await json("push/subscribe", { subscription, locale: "en", turnComplete });
  assert.equal(state().subscriptions.length, 1);
  assert.equal(state().subscriptions[0].turnComplete, true);
  await json("push/subscribe", { endpoint: subscription.endpoint }, "DELETE");
  assert.equal(state().subscriptions.length, 0);
  report.checks.push("subscription upsert and removal");
  return publicKey;
}

async function optimization({ base, cwd }) {
  const start = performance.now();
  const response = await fetch(base + "/api/prompt-optimization", {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(12000),
    body: JSON.stringify({ mode: "quick", draft: "Short draft", model, cwd }),
  });
  assert.equal(response.status, 200);
  let first;
  let text = "";
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    text += chunk;
    if (first === undefined && text.includes("\n")) first = performance.now() - start;
  }
  const rows = text.trim().split("\n").map(line => JSON.parse(line));
  assert.equal(rows[0].type, "delta");
  assert.deepEqual(rows.at(-1), { type: "done", text: "Edited" });
  return first;
}

function stats(values) {
  const sorted = values.toSorted((a, b) => a - b);
  return { samples: values, p95: sorted[Math.ceil(sorted.length * 0.95) - 1] };
}

async function compare(pair) {
  const actions = {
    models: c => c.json("models" + c.query),
    mcp: c => c.json("mcp" + c.query),
    update: c => c.json("app-update"),
    ...(!platformOnly && { optimization }),
  };
  for (const [name, action] of Object.entries(actions)) {
    const times = [[], []];
    for (let i = 0; i <= report.samples; i++) {
      for (const index of i % 2 ? [0, 1] : [1, 0]) {
        const start = performance.now();
        const result = await action(pair[index]);
        const elapsed = performance.now() - start;
        if (name === "models") assert.ok(result.modelList.some(entry => entry.provider === "fixture"));
        if (name === "mcp") assert.ok(result.servers.some(s => s.name === "probe"));
        if (name === "update") assert.equal(result.updateAvailable, true);
        if (i) times[index].push(name === "optimization" ? result : elapsed);
      }
    }
    const [baseline, candidate] = times.map(stats);
    const delta = candidate.p95 - baseline.p95;
    const limit = Math.max(20, baseline.p95 * 0.1);
    report.results[name] = { baseline, candidate, delta, limit, passed: delta <= limit };
  }
}

try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const environment = {
    NODE_OPTIONS: "--import=" + new URL("./p4-5-local-network.mjs", import.meta.url).href,
    PI_WEB_DESKTOP_SKIP_VERSION_CHECK: "0", TEST_RELEASE_ORIGIN: origin,
  };
  const original = seed("original", origin);
  const migrated = seed("migrated", origin);
  const run = (f, env = environment) => withService(join(service, "server.mjs"), service,
    { ...testEnvironment(migrated.home), ...env }, base => f(client(base, migrated)), log);
  let vapid;
  await withProductionCli(installed, original.home, async base => {
    await run(async candidate => {
      const pair = [client(base, original), candidate];
      for (const side of pair) await side.json("app-update", undefined, "GET", 502);
      await compare(pair);
      assert.equal(releases.length, 4);
      for (const side of pair) {
        assert.ok(!existsSync(side.marker));
        assert.ok(!existsSync(side.counter));
      }
      await settings(candidate);
      await auth(candidate);
      vapid = await notifications(candidate);
      const config = migrated.agentFile("models.json");
      writeFileSync(config, "{broken");
      await candidate.json("models-config", undefined, "GET", 422);
      await candidate.json("models-config", {}, "PUT", 409);
      assert.equal(readFileSync(config, "utf8"), "{broken");
      if (platformOnly) {
        await candidate.json("prompt-optimization", {}, "POST", 404);
        await candidate.json("sessions/platform/auto-name", {}, "POST", 404);
        assert.equal(calls.length, 0);
      }
    });
  }, log, environment);
  await run(async ({ json }) => {
    assert.equal((await json("push/config")).publicKey, vapid);
    assert.equal((await json("queue-modes")).followUpMode, "all");
    assert.equal((await json("app-update")).updateAvailable, false);
    assert.equal(releases.length, 4);
    report.checks.push("corrupt configuration preserved, queue and VAPID recovered, offline restart");
  }, { ...environment, PI_OFFLINE: "1" });
  report.provider = calls.length ? stats(calls) : { samples: [] };
  assert.ok(Object.values(report.results).every(item => item.passed));
  console.log("PASS", report.checks, Object.keys(report.results));
} catch (error) {
  report.failure = String(error);
  throw error;
} finally {
  server.close();
  server.closeAllConnections();
  log.end();
  writeFileSync(join(artifacts, "summary.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(artifacts);
  rmSync(tmp, { recursive: true, force: true });
}

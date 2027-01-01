import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { loadPiSdkInternals } from "../src/sdk.ts";
import { resolveConnectableMcpEntry } from "../src/mcp/entry.ts";
import { readMcpOverview } from "../src/mcp/overview.ts";
import { testMcpServer } from "../src/mcp/test.ts";

test("settings never launch stdio, two concurrent Tests start and release one real server", async (t) => {
  const agentDir = await mkdtemp(join(tmpdir(), "pi-mcp-settings-"));
  const prior = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  t.after(async () => {
    if (prior === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = prior;
    await rm(agentDir, { recursive: true, force: true });
  });
  const log = join(agentDir, "events.txt");
  const sourcePath = join(agentDir, "mcp.json");
  const script = join(agentDir, "server.mjs");
  const fixture = new URL("../../../tests/fixtures/mcp/mcp-env-server.mjs", import.meta.url);
  await writeFile(script, `
    import { appendFileSync } from "node:fs";
    const log = process.env.MCP_LIFECYCLE;
    appendFileSync(log, "start\\n");
    process.on("exit", () => appendFileSync(log, "stop\\n"));
    await import(${JSON.stringify(fixture.href)});
  `);
  const config = { command: process.execPath, args: [script], env: { MCP_LIFECYCLE: log, API_KEY: "test-private-value" } };
  await writeFile(sourcePath, JSON.stringify({ mcpServers: { counter: config } }));
  const sdk = await loadPiSdkInternals();
  assert.equal(sdk.ok, true, sdk.reason);
  const overview = await readMcpOverview({ agentDir, environment: {} });
  assert.equal(overview.servers.length, 1);
  assert.equal(overview.servers[0].status, undefined);
  assert.ok(!JSON.stringify(overview).includes(config.env.API_KEY));
  const project = join(agentDir, "project");
  await mkdir(join(project, ".pi"), { recursive: true });
  await writeFile(join(project, ".pi", "mcp.json"), JSON.stringify({ mcpServers: { counter: config } }));
  const roots = async () => new Set([project]);
  const projectRequest = { name: "counter", scope: "project", cwd: project };
  const outside = await resolveConnectableMcpEntry(projectRequest, async () => new Set());
  assert.equal(outside.body.reason, "cwd-denied");
  const untrusted = await resolveConnectableMcpEntry(projectRequest, roots);
  assert.equal(untrusted.body.reason, "project-untrusted");

  const target = await resolveConnectableMcpEntry({ name: "counter", scope: "global", cwd: project }, roots);
  assert.ok(target.config);
  assert.equal(target.internals.McpServerConnection, sdk.McpServerConnection);
  assert.equal(existsSync(log), false);
  assert.equal(existsSync(join(agentDir, "mcp-auth.json")), false);

  let modelLoads = 0;
  const options = { loadModelRuntime: async () => { modelLoads++; } };
  const [first, second] = await Promise.all([testMcpServer(target, sdk, options), testMcpServer(target, sdk, options)]);
  assert.equal(first.state, "connected", first.error);
  assert.equal(first.toolCount, 4);
  assert.equal(second, first);
  assert.equal(modelLoads, 0);
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline && !(await readFile(log, "utf8")).includes("stop")) await delay(25);
  assert.equal(await readFile(log, "utf8"), "start\nstop\n");
  const refreshed = await readMcpOverview({ agentDir, environment: {} });
  assert.equal(refreshed.servers[0].status?.state, "connected");
  assert.equal(await readFile(log, "utf8"), "start\nstop\n");
});

test("provider credentials load lazily once per connection and refresh on each token request", async () => {
  const calls = [];
  const sdk = await loadPiSdkInternals();
  assert.equal(sdk.ok, true, sdk.reason);
  const target = {
    scope: "global",
    name: "provider-test",
    sourcePath: "mcp.json",
    configKey: "fake-http",
    config: { url: "https://example.invalid", auth: { provider: "local" } },
    cwd: tmpdir(),
  };
  const internals = {
    ...sdk,
    McpOAuthCredentialStore: class {},
    McpServerConnection: class {
      state = "connected";
      tools = [];
      constructor({ providerToken }) {
        calls.push("create");
        this.providerToken = providerToken;
      }
      async getClient() {
        calls.push("connect");
        calls.push(await this.providerToken("local"), await this.providerToken("local"));
        return {};
      }
      async close() { calls.push("close"); }
    },
  };
  const result = await testMcpServer(target, internals, {
    async loadModelRuntime() {
      calls.push("load");
      let version = 0;
      return { async getAuth(name) { return { auth: { apiKey: name + ++version } }; } };
    },
  });
  assert.equal(result.state, "connected");
  assert.deepEqual(calls, ["create", "connect", "load", "local1", "local2", "close"]);
});

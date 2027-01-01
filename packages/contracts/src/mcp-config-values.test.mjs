import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";
import { childEnv } from "../../../bin/desktop-env.js";
import { previousEnv } from "../../../bin/legacy-identifiers.mjs";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const values = await jiti.import("./mcp-config-values.ts");
const transport = await jiti.import("../../../runtime/pi/src/mcp/transport.ts");
const { configValueEnvVarNames, isCommandConfigValue } = await jiti.import("../../mcp-import/src/index.ts");
const { loadPiSdkInternals } = await jiti.import("../../../runtime/pi/src/sdk.ts");

const internals = await loadPiSdkInternals();
assert.equal(internals.ok, true, internals.reason);

test("the server uses the very same value walk and PI_WEB_PASSWORD rule", () => {
  assert.equal(transport.resolvedConfigValues, values.resolvedConfigValues);
  assert.equal(transport.findWebPasswordField, values.findWebPasswordField);
  assert.equal(transport.WEB_PASSWORD_VARIABLE, "PI_WEB_PASSWORD");
});

test("the browser's parsers find PI_WEB_PASSWORD where the SDK's do", () => {
  const browser = { isCommandConfigValue, getConfigValueEnvVarNames: configValueEnvVarNames };
  for (const config of [
    { command: "x", env: { A: "${PI_WEB_PASSWORD}" } },
    { command: "x", env: { A: "$pi_web_password" } },
    { command: "x", env: { A: "$$PI_WEB_PASSWORD" } },
    { command: "x", env: { A: "!echo $PI_WEB_PASSWORD" } },
    { url: "https://x.example/mcp", headers: { Authorization: "Bearer ${PI_WEB_PASSWORD}" } },
    { url: "https://x.example/mcp", oauth: { clientSecret: "${PI_WEB_PASSWORD}" } },
    { url: "https://x.example/mcp", env: { A: "${PI_WEB_PASSWORD}" } },
    { command: "x", headers: { A: "${PI_WEB_PASSWORD}" } },
  ]) {
    assert.deepEqual(values.findWebPasswordField(config, browser), values.findWebPasswordField(config, internals), JSON.stringify(config));
  }
});

test("MCP and project commands filter the same password aliases as the launcher", async () => {
  const { sanitizeProjectCommandEnvironment } = await jiti.import("@pi-web-desktop/core/security/project-environment");
  const { HOST_PASSWORD_NAMES, HOST_IPC_NAMES } = await jiti.import("@pi-web-desktop/contracts/host-env");
  const aliases = ["PI_WEB_DESKTOP", "PI_WEB", previousEnv];
  assert.deepEqual(HOST_PASSWORD_NAMES, aliases.map((name) => name + "_PASSWORD"));
  assert.deepEqual(HOST_IPC_NAMES, aliases.map((name) => name + "_LAUNCHER_IPC"));
  const environment = Object.fromEntries([...HOST_PASSWORD_NAMES, ...HOST_IPC_NAMES].map((name) => [name, "local"]));
  assert.deepEqual(childEnv(environment), {});
  assert.deepEqual(sanitizeProjectCommandEnvironment(environment), {});
  for (const name of HOST_PASSWORD_NAMES) {
    const config = { command: "server", env: { TOKEN: "$" + name } };
    assert.deepEqual(values.findWebPasswordField(config, internals), { kind: "env", name: "TOKEN" });
    assert.equal(values.isWebPasswordVariable(name.toLowerCase()), true);
  }
});

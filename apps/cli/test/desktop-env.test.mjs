import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { createJiti } from "jiti";
import { childEnv, desktopEnv, discardLegacyPasswords } from "../../../bin/desktop-env.js";
import { getHelpText } from "../../../bin/pi-web-options.js";

function setEnv(t, entries) {
  for (const [key, value] of Object.entries(entries)) {
    const original = process.env[key];
    t.after(() => {
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    });
    process.env[key] = value;
  }
}

test("desktop settings override upstream settings even when explicitly empty", () => {
  const env = { PI_WEB_ALLOWED_HOSTS: "proxy.example" };
  assert.equal(desktopEnv("ALLOWED_HOSTS", env), "proxy.example");
  assert.equal(desktopEnv("ALLOWED_HOSTS", { ...env, PI_WEB_DESKTOP_ALLOWED_HOSTS: "" }), "");
});

test("only loopback legacy hostnames reach the server and launcher children", () => {
  const local = { PI_WEB_HOSTNAME: "::1" };
  assert.equal(desktopEnv("HOSTNAME", local), "::1");
  assert.deepEqual(childEnv(local), local);
  const remote = { PI_WEB_HOSTNAME: "old.example" };
  assert.equal(desktopEnv("HOSTNAME", remote), undefined);
  assert.deepEqual(childEnv(remote), {});
  const explicit = { PI_WEB_DESKTOP_HOSTNAME: "0.0.0.0" };
  assert.equal(desktopEnv("HOSTNAME", { ...remote, ...explicit }), "0.0.0.0");
  assert.deepEqual(childEnv({ ...remote, ...explicit }), explicit);
});

test("launcher helpers remove credentials and IPC markers without changing the host", () => {
  const keep = { PI_CODING_AGENT_DIR: "~/agent", PI_OFFLINE: "1", PI_WEB_PORT: "8080" };
  const env = Object.freeze({
    ...keep,
    PI_WEB_DESKTOP_PASSWORD: "new", PI_WEB_PASSWORD: "old",
    Pi_Web_Desktop_Launcher_Ipc: "1", PI_WEB_LAUNCHER_IPC: "1",
    Pi_Web_Password: "old", Pi_Web_Hostname: "0.0.0.0",
  });
  assert.equal(desktopEnv("PASSWORD", env), undefined);
  assert.equal(desktopEnv("PASSWORD", { PI_WEB_PASSWORD: "old" }), undefined);
  assert.deepEqual(childEnv(env), keep);
  assert.doesNotMatch(getHelpText(), /password|basic auth/i);
});

test("obsolete secrets loaded from .env are discarded before spawning children", (t) => {
  setEnv(t, { PI_WEB_DESKTOP_PASSWORD: "current", PI_WEB_PASSWORD: "legacy" });
  discardLegacyPasswords();
  assert.equal(process.env.PI_WEB_DESKTOP_PASSWORD, undefined);
  assert.equal(process.env.PI_WEB_PASSWORD, undefined);
  const child = spawnSync(process.execPath, ["-e", "process.exit(process.env.PI_WEB_DESKTOP_PASSWORD || process.env.PI_WEB_PASSWORD ? 1 : 0)"]);
  assert.equal(child.status, 0);
});

test("host and framing policy use the new lists instead of merging in legacy permissions", async (t) => {
  const jiti = createJiti(import.meta.url);
  const { isApiRequestHostAllowed } = await jiti.import("../../server/src/security/request-security.ts");
  const { frameAncestorSources } = await jiti.import("../../server/src/security/frame-ancestors.ts");
  const allowed = (host) => isApiRequestHostAllowed(new Request("http://localhost/", { headers: { host } }));
  setEnv(t, { PI_WEB_HOSTNAME: "old.example", PI_WEB_ALLOWED_HOSTS: "proxy.example", PI_WEB_FRAME_ANCESTORS: "*" });
  setEnv(t, { PI_WEB_DESKTOP_HOSTNAME: "new.example", PI_WEB_DESKTOP_ALLOWED_HOSTS: "current.example", PI_WEB_DESKTOP_FRAME_ANCESTORS: "https://frame.example" });
  assert.equal(allowed("new.example"), true);
  assert.equal(allowed("current.example"), true);
  assert.equal(allowed("old.example"), false);
  assert.equal(allowed("proxy.example"), false);
  assert.deepEqual(frameAncestorSources(), ["https://frame.example"]);
  delete process.env.PI_WEB_DESKTOP_HOSTNAME;
  delete process.env.PI_WEB_DESKTOP_ALLOWED_HOSTS;
  assert.equal(allowed("old.example"), false);
  assert.equal(allowed("proxy.example"), true);
});

test("a retired nightly cannot leak credentials to a child or an MCP server", async () => {
  const { previousEnv } = await import("../../../bin/legacy-identifiers.mjs");
  const key = previousEnv + "_PASSWORD";
  const { isWebPasswordVariable, mentionedWebPassword } = await createJiti(import.meta.url).import("../../../packages/contracts/src/mcp-config-values.ts");
  assert.equal(isWebPasswordVariable(key.toLowerCase()), true);
  assert.equal(mentionedWebPassword("$" + key), key);
  assert.deepEqual(childEnv({ [key]: "retired", [previousEnv + "_LAUNCHER_IPC"]: "1" }), {});
});

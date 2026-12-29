import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { createJiti } from "jiti";
import { childEnv, discardLegacyPasswords } from "../bin/wb-env.js";
import { getHelpText } from "../bin/pi-web-options.js";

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

test("launcher helpers remove legacy credentials and IPC markers without changing the host", () => {
  const env = { PI_WB_PASSWORD: "new", PI_WEB_PASSWORD: "old", Pi_Wb_Launcher_Ipc: "1", PI_WEB_LAUNCHER_IPC: "1", PI_OFFLINE: "1" };
  assert.deepEqual(childEnv(env), { PI_OFFLINE: "1" });
  assert.equal(env.PI_WB_PASSWORD, "new");
  assert.equal(env.PI_WEB_PASSWORD, "old");
  assert.doesNotMatch(getHelpText(), /password|basic auth/i);
});

test("obsolete secrets loaded from .env are discarded before spawning children", (t) => {
  setEnv(t, { PI_WB_PASSWORD: "current", PI_WEB_PASSWORD: "legacy" });
  discardLegacyPasswords();
  assert.equal(process.env.PI_WB_PASSWORD, undefined);
  assert.equal(process.env.PI_WEB_PASSWORD, undefined);
  const child = spawnSync(process.execPath, ["-e", "process.exit(process.env.PI_WB_PASSWORD || process.env.PI_WEB_PASSWORD ? 1 : 0)"]);
  assert.equal(child.status, 0);
});

test("host and framing policy use the new lists instead of merging in legacy permissions", async (t) => {
  const jiti = createJiti(import.meta.url);
  const { isApiRequestHostAllowed } = await jiti.import("./request-security.ts");
  const { frameAncestorSources } = await jiti.import("./frame-ancestors.ts");
  const allowed = (host) => isApiRequestHostAllowed(new Request("http://localhost/", { headers: { host } }));
  setEnv(t, { PI_WEB_HOSTNAME: "old.example", PI_WEB_ALLOWED_HOSTS: "proxy.example", PI_WEB_FRAME_ANCESTORS: "*" });
  setEnv(t, { PI_WB_HOSTNAME: "new.example", PI_WB_ALLOWED_HOSTS: "current.example", PI_WB_FRAME_ANCESTORS: "https://frame.example" });
  assert.equal(allowed("new.example"), true);
  assert.equal(allowed("current.example"), true);
  assert.equal(allowed("old.example"), false);
  assert.equal(allowed("proxy.example"), false);
  assert.deepEqual(frameAncestorSources(), ["https://frame.example"]);
  delete process.env.PI_WB_ALLOWED_HOSTS;
  assert.equal(allowed("proxy.example"), true);
});

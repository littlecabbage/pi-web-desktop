import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { createJiti } from "jiti";
import { childEnv, webPassword } from "../bin/wb-env.js";
import { isolateWebPassword, isValidWebPassword } from "./web-auth.ts";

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

test("launcher helpers remove both credentials and IPC markers without changing the host", () => {
  const env = { PI_WB_PASSWORD: "new", PI_WEB_PASSWORD: "old", Pi_Wb_Launcher_Ipc: "1", PI_WEB_LAUNCHER_IPC: "1", PI_OFFLINE: "1" };
  assert.deepEqual(childEnv(env), { PI_OFFLINE: "1" });
  assert.equal(webPassword(env), "new");
  assert.equal(webPassword({ ...env, PI_WB_PASSWORD: "" }), "old");
});

test("authentication survives instrumentation and separate bundles, children inherit no password", async (t) => {
  setEnv(t, { PI_WB_PASSWORD: "current", PI_WEB_PASSWORD: "legacy" });
  t.after(() => { delete process[Symbol.for("pi-wb:login-password")]; });
  assert.equal(isValidWebPassword("current"), true);
  assert.equal(isValidWebPassword("legacy"), false);
  isolateWebPassword();
  isolateWebPassword();
  const otherBundle = await import("./web-auth.ts?second");
  assert.equal(otherBundle.isValidWebPassword("current"), true);
  assert.equal(otherBundle.isValidWebPassword("legacy"), false);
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

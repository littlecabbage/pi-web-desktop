// After building the server: node apps/web/dev-check.mjs
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { get } from "node:http";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { monitorWorkspace, openFixtureChat, seedWorkspace, viewport } from "../../tests/e2e/web-workspace.mjs";
import { withService } from "../../tests/contracts/standalone-server.mjs";
import { testEnvironment } from "../../tests/production-cli.mjs";

const root = resolve(import.meta.dirname, "../..");
const home = realpathSync(mkdtempSync(resolve(tmpdir(), "pi-dev-")));
try {
  seedWorkspace(home);
  const env = { ...testEnvironment(home), PI_WEB_DESKTOP_APP_NAME: "Pi dev" };
  await withService("bin/dev.mjs", root, env, async base => {
    for (const path of ["/", "/@vite/client", "/api/cwd/browse?path=~"]) {
      const [response] = await once(get(base + path, { headers: { host: "untrusted.test" } }), "response");
      response.resume();
      assert.equal(response.statusCode, 403);
      assert.equal((await fetch(base + path, { headers: { Origin: "https://untrusted.test" } })).status, 403);
    }
    const index = await fetch(base);
    assert.equal(index.headers.get("content-security-policy"), "frame-ancestors 'self'");
    assert.equal(index.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.match(await index.text(), /\/@vite\/client/);
    assert.equal((await (await fetch(base + "/manifest.webmanifest")).json()).name, "Pi dev");
    assert.equal((await (await fetch(base + "/api/cwd/browse?path=~")).json()).path, home);
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const page = await browser.newPage({ viewport, locale: "en-US", reducedMotion: "reduce" });
      const errors = [];
      monitorWorkspace(page, errors);
      page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
      const failed = page.waitForEvent("pageerror").then(error => { throw error; });
      const connected = page.waitForEvent("websocket", socket => socket.url().startsWith(base.replace("http:", "ws:") + "/"));
      try {
        const [socket] = await Promise.race([failed, Promise.all([connected, openFixtureChat(page, base)])]);
        assert.equal(socket.isClosed(), false);
        assert.deepEqual(errors, []);
        console.log("PASS Chrome " + browser.version() + " development session, API, HMR and request policy");
      } catch (error) {
        console.error(errors);
        throw error;
      }
    } finally {
      await browser.close();
    }
  });
} finally {
  rmSync(home, { recursive: true, force: true });
}

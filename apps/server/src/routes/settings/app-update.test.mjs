import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

test("checks only published stable desktop releases and honors both skip settings", async (t) => {
  for (const key of ["PI_OFFLINE", "PI_WEB_DESKTOP_SKIP_VERSION_CHECK", "PI_WEB_SKIP_VERSION_CHECK", "NEXT_PUBLIC_APP_VERSION"]) {
    const saved = process.env[key];
    t.after(() => {
      if (saved === undefined) delete process.env[key];
      else process.env[key] = saved;
    });
    delete process.env[key];
  }
  process.env.NEXT_PUBLIC_APP_VERSION = "0.26.0";
  const { GET } = await createJiti(import.meta.url, { alias: { "@": process.cwd() } }).import("./app-update.ts");
  let draft = true;
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ tag_name: "v0.26.1", draft }));
  process.env.PI_WEB_SKIP_VERSION_CHECK = "1";
  assert.equal((await (await GET()).json()).updateAvailable, false);
  process.env.PI_WEB_DESKTOP_SKIP_VERSION_CHECK = "1";
  process.env.PI_WEB_SKIP_VERSION_CHECK = "0";
  assert.equal((await (await GET()).json()).updateAvailable, false);
  assert.equal(fetch.mock.callCount(), 0);
  process.env.PI_WEB_DESKTOP_SKIP_VERSION_CHECK = "0";
  process.env.PI_WEB_SKIP_VERSION_CHECK = "1";
  assert.equal((await GET()).status, 502);
  draft = false;
  const status = await (await GET()).json();
  assert.equal(fetch.mock.calls[0].arguments[0], "https://api.github.com/repos/littlecabbage/pi-web-desktop/releases/latest");
  assert.equal(status.updateAvailable, true);
  assert.equal(status.releaseUrl, "https://github.com/littlecabbage/pi-web-desktop/releases/tag/v0.26.1");
  process.env.PI_OFFLINE = "1";
  assert.equal((await (await GET()).json()).updateAvailable, false);
});

test("a new repository without a stable release shows no update", async (t) => {
  const key = Symbol.for("pi-web-desktop:app-update");
  delete globalThis[key];
  t.after(() => { delete globalThis[key]; });
  const { GET } = await createJiti(import.meta.url, { alias: { "@": process.cwd() } }).import("./app-update.ts");
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 404 }));
  const response = await GET();
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(result.updateAvailable, false);
  assert.equal(result.releaseUrl, "");
  assert.equal(result.latestVersion, "");
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { GET, dynamic } = await jiti.import("./manifest.webmanifest/route.ts");

test("the offline fallback names the same app as the installable PWA", async () => {
  const { APP_NAME } = await jiti.import("@/lib/brand");
  const html = await readFile(new URL("../public/offline.html", import.meta.url), "utf8");
  assert.ok(html.includes(`<title>${APP_NAME} is offline</title>`));
  assert.ok(html.includes(`<h1>${APP_NAME} is offline</h1>`));
  assert.ok(html.includes(`local ${APP_NAME} server`));
});

test("manifest route reads the app name at runtime without changing other metadata", async () => {
  const original = process.env.PI_WEB_DESKTOP_APP_NAME;
  const legacy = process.env.PI_WEB_APP_NAME;
  const getManifest = async () => {
    const response = GET();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "application/manifest+json");
    return response.json();
  };

  try {
    assert.equal(dynamic, "force-dynamic");
    delete process.env.PI_WEB_DESKTOP_APP_NAME;
    delete process.env.PI_WEB_APP_NAME;
    const defaults = await getManifest();
    assert.equal(defaults.id, "/pi-web-desktop");
    assert.equal(defaults.start_url, "/");
    assert.equal(defaults.name, "Pi Web Desktop");
    assert.equal(defaults.short_name, "Pi Web Desktop");

    // Reuse the same imported function: the environment must not be captured
    // at module load time (or baked into a statically generated manifest).
    for (const [value, oldValue, expected] of [
      ["", " \t\n ", "Pi Web Desktop"],
      [undefined, " Work Pi ", "Work Pi"],
      ["  ", "Another Pi", "Another Pi"],
      ["  工作 Pi 🚀 \n", "Old name", "工作 Pi 🚀"],
      ["Work Pi", "", "Work Pi"],
    ]) {
      if (value === undefined) delete process.env.PI_WEB_DESKTOP_APP_NAME;
      else process.env.PI_WEB_DESKTOP_APP_NAME = value;
      process.env.PI_WEB_APP_NAME = oldValue;
      const expectedManifest = {
        ...defaults,
        name: expected,
        short_name: expected,
      };
      assert.deepEqual(await getManifest(), expectedManifest);
    }
  } finally {
    if (original === undefined) delete process.env.PI_WEB_DESKTOP_APP_NAME;
    else process.env.PI_WEB_DESKTOP_APP_NAME = original;
    if (legacy === undefined) delete process.env.PI_WEB_APP_NAME;
    else process.env.PI_WEB_APP_NAME = legacy;
  }
});

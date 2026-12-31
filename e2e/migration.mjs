import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { DRAFT_PREFIX, MAX_STORED_DRAFTS } = await jiti.import("../features/migration/storage.ts");
const { NIGHTLY_STORAGE_PREFIX } = await jiti.import("../features/migration/legacy.ts");

// Use separate browser profiles so the receiving workspace cannot see the
// source's localStorage. Only the downloaded file crosses that boundary.
export async function checkBrowserMigration({ browser, base }) {
  const openGeneral = async (context) => {
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    await page.goto(base);
    // A fresh desktop profile opens Home over the workspace sidebar.
    await page.locator("#home-heading").locator("..")
      .getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("navigation", { name: "Settings", exact: true })
      .getByRole("button", { name: "General", exact: true }).click();
    await page.getByRole("heading", { name: "Transfer browser data" }).waitFor();
    return page;
  };

  const options = { viewport: { width: 1440, height: 900 }, locale: "en-US" };
  const source = await browser.newContext(options);
  const target = await browser.newContext(options);
  try {
    await source.addInitScript((nightly) => {
      localStorage.setItem("pi-web:draft:sample", JSON.stringify({ text: "Earlier version", at: Date.now() }));
      localStorage.setItem(nightly + "draft:sample", JSON.stringify({ text: "Resume my review", at: 2 }));
      localStorage.setItem("pi-web:draft:deferred", JSON.stringify({ text: "Continue later", at: 1 }));
      localStorage.setItem(nightly + "prompt-optimization:v1:quick", JSON.stringify({ provider: "private-rewrite", id: "example" }));
      localStorage.setItem("pi-web:password", "excluded-test-value");
    }, NIGHTLY_STORAGE_PREFIX);
    const from = await openGeneral(source);
    const [download] = await Promise.all([
      from.waitForEvent("download"),
      from.getByRole("button", { name: "Export JSON" }).click(),
    ]);
    const path = await download.path();
    assert.equal(download.suggestedFilename(), "pi-web-desktop-browser.json");
    const text = await readFile(path, "utf8");
    assert.doesNotMatch(text, /excluded-test-value|private-rewrite|Earlier version/);
    const exported = JSON.parse(text);
    assert.equal(exported.format, "pi-web-desktop/browser");
    assert.equal(exported.drafts.find((item) => item.key === "sample")?.text, "Resume my review");
    assert.equal(await from.evaluate(() => JSON.parse(localStorage.getItem("pi-web:draft:sample")).text), "Earlier version");
    assert.ok(await from.evaluate((prefix) => localStorage.getItem(prefix + "draft:sample"), NIGHTLY_STORAGE_PREFIX));

    await target.addInitScript(({ prefix, limit }) => {
      for (let i = 0; i < limit; i++) {
        localStorage.setItem(prefix + "existing-" + i, JSON.stringify({ text: "Keep", at: i }));
      }
      localStorage.setItem("pi-web:draft:waiting", JSON.stringify({ text: "Same origin", at: 1 }));
    }, { prefix: DRAFT_PREFIX, limit: MAX_STORED_DRAFTS });
    const to = await openGeneral(target);
    const readDraft = (id) => to.evaluate((key) => JSON.parse(localStorage.getItem(key)), DRAFT_PREFIX + id);
    const clearDraft = (id) => to.evaluate((key) => localStorage.removeItem(key), DRAFT_PREFIX + id);
    assert.equal(await readDraft("sample"), null);
    const upload = async () => {
      const [chooser] = await Promise.all([
        to.waitForEvent("filechooser"),
        to.getByRole("button", { name: "Import JSON" }).click(),
      ]);
      const confirm = to.waitForEvent("dialog");
      await chooser.setFiles({ name: download.suggestedFilename(), mimeType: "application/json", buffer: Buffer.from(text) });
      const dialog = await confirm;
      assert.equal(dialog.type(), "confirm");
      await dialog.accept();
    };
    await upload();
    await to.getByRole("status").filter({ hasText: /Drafts skipped: 2\..*same JSON file/ }).waitFor();
    assert.equal(await readDraft("waiting"), null);
    // The pending same-origin draft takes one freed slot before the JSON retry.
    await clearDraft("existing-0");
    await clearDraft("existing-2");
    await upload();
    await to.getByRole("status").filter({ hasText: /Drafts skipped: 1\..*same JSON file/ }).waitFor();
    assert.equal((await readDraft("waiting")).text, "Same origin");
    assert.equal((await readDraft("sample")).text, "Resume my review");
    assert.equal(await readDraft("deferred"), null);
    await clearDraft("sample");
    await upload();
    await to.getByText("Items imported: 1. Reload the page to apply.", { exact: true }).waitFor();
    assert.equal(await readDraft("sample"), null, "retry must not resurrect the cleared draft");
    assert.equal((await readDraft("deferred")).text, "Continue later");
    assert.equal((await readDraft("existing-1")).text, "Keep");
    await clearDraft("deferred");
    await upload();
    await to.getByText("Nothing new to import.", { exact: true }).waitFor();
    assert.equal(await readDraft("deferred"), null, "a completed transfer must not replay");
    console.log("PASS: private browser transfer, capacity warning, retry and replay protection");
  } finally {
    await Promise.all([source.close(), target.close()]);
  }
}

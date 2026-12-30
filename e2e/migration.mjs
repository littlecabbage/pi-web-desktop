import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createJiti } from "jiti";

const { DRAFT_PREFIX, MAX_STORED_DRAFTS } = await createJiti(import.meta.url).import("../features/migration/storage.ts");

// Use separate browser profiles so the receiving workspace cannot see the
// source's localStorage. Only the downloaded file crosses that boundary.
export async function checkBrowserMigration({ browser, base }) {
  const openGeneral = async (context) => {
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    await page.goto(base);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("navigation", { name: "Settings", exact: true })
      .getByRole("button", { name: "General", exact: true }).click();
    await page.getByRole("heading", { name: "Transfer browser data" }).waitFor();
    return page;
  };

  const options = { viewport: { width: 1440, height: 900 }, locale: "en-US" };
  const source = await browser.newContext(options);
  const target = await browser.newContext(options);
  try {
    await source.addInitScript(() => {
      localStorage.setItem("pi-web:draft:sample", JSON.stringify({ text: "Resume my review", at: Date.now() }));
      localStorage.setItem("pi-web:draft:deferred", JSON.stringify({ text: "Continue later", at: 1 }));
      localStorage.setItem("pi-web:password", "excluded-test-value");
    });
    const from = await openGeneral(source);
    const [download] = await Promise.all([
      from.waitForEvent("download"),
      from.getByRole("button", { name: "Export JSON" }).click(),
    ]);
    const path = await download.path();
    assert.equal(download.suggestedFilename(), "pi-web-desktop-browser.json");
    const text = await readFile(path, "utf8");
    assert.doesNotMatch(text, /excluded-test-value/);
    assert.equal(JSON.parse(text).drafts.find((item) => item.key === "sample")?.text, "Resume my review");
    assert.ok(await from.evaluate(() => localStorage.getItem("pi-web:draft:sample")));

    const to = await openGeneral(target);
    // Only the newest of the two drafts will fit on the first attempt.
    await to.evaluate(({ prefix, limit }) => {
      for (let i = 1; i < limit; i++) {
        localStorage.setItem(prefix + "existing-" + i, JSON.stringify({ text: "Keep", at: i }));
      }
    }, { prefix: DRAFT_PREFIX, limit: MAX_STORED_DRAFTS });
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
    await to.getByRole("status").filter({ hasText: /Drafts skipped: 1\..*same JSON file/ }).waitFor();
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

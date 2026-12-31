import assert from "node:assert/strict";
import { join } from "node:path";
import { isHomeEnabled } from "./landing-view.mjs";

// Both sessions share a project and its tabs. Only split mode pins the viewer on a session switch.
export async function checkDesktopFileWorkspace(page, { project, baseURL, sessionA, sessionB }) {
  const bar = page.locator("[data-workspace-bar]");
  const split = page.locator('[data-session-split="true"]');
  const files = page.locator("[data-desktop-files]");
  const viewer = page.locator("[data-workspace-viewer]:visible");
  const composer = page.locator(".chat-input-textarea:visible");
  const sessions = page.locator("#session-sidebar-panel-sessions");
  const tab = (name) => bar.getByText(name, { exact: true });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const file = (name) => files.getByTitle(join(project, name).replace(/\\/g, "/"), { exact: true });
  const row = (id) => sessions.locator(`[data-row-key$=":${id}"]`);
  const selected = async (id) => {
    await row(id).locator('a.session-tree-main[aria-current="true"]').waitFor();
    await page.waitForURL((url) => url.searchParams.get("session") === id);
  };
  const switchSession = async (id) => {
    // The fixture project can exceed the initial family window.
    if (!(await row(id).count())) {
      await sessions.locator('.session-tree-session.is-selected ~ [data-row-key^="more:"] [data-more-action="more"]').first().click();
    }
    await row(id).locator("a.session-tree-main").click();
    await selected(id);
    await tab("Session").waitFor();
  };

  const url = new URL("/", baseURL);
  url.searchParams.set("session", sessionA);
  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  await button("Hide sidebar").or(button("Show sidebar")).waitFor();
  if (await button("Show sidebar").isVisible()) await button("Show sidebar").click();
  await selected(sessionA);
  await composer.waitFor();
  await tab("Session").waitFor();
  await files.or(button("Show file panel")).first().waitFor();
  if (await button("Show file panel").isVisible()) await button("Show file panel").click();
  await file("preview.html").waitFor();

  const initialDraft = await composer.inputValue();
  await composer.fill("Keep this draft while reading");
  if (await isHomeEnabled(baseURL)) {
    await button("Home").click();
    await page.locator("#home-heading").waitFor();
    await page.waitForURL(current => current.pathname === "/" && !current.searchParams.has("session"));
    assert.equal(await button("Back to workspace").count(), 0);
    assert.equal(await composer.evaluateAll(inputs => inputs.some(input => input.value === "Keep this draft while reading")), false);
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    await selected(sessionA);
    await composer.waitFor();
    await file("preview.html").waitFor();
  }
  assert.equal(await composer.inputValue(), "Keep this draft while reading");
  await file("preview.html").click();
  await tab("preview.html").waitFor();
  await viewer.locator(".file-viewer-content").filter({ hasText: "notes" }).waitFor();
  await selected(sessionA);
  const [left, center, right] = await Promise.all([sessions.boundingBox(), viewer.boundingBox(), files.boundingBox()]);
  assert.ok(left && center && right && left.x + left.width <= center.x + 1 && center.x + center.width <= right.x + 1,
    "the file opens between the session list and the right-hand file tree");
  assert.equal(await page.locator("[data-file-scope]").count(), 0);
  assert.equal(await button("Single pane").getAttribute("aria-pressed"), "true");
  await tab("Session").click();
  await viewer.waitFor({ state: "hidden" });
  assert.equal(await composer.inputValue(), "Keep this draft while reading");
  await composer.fill(initialDraft);
  await tab("preview.html").click();
  await viewer.waitFor();

  await button("Split view").click();
  await split.waitFor();
  await viewer.waitFor();
  const [chat, side] = await Promise.all([composer.boundingBox(), viewer.boundingBox()]);
  assert.ok(chat && side && chat.x + chat.width <= side.x + 1, "the open file sits beside the chat");
  await tab("Session").click();
  await viewer.waitFor();
  assert.equal(await composer.evaluate(input => document.activeElement === input), true);
  await tab("preview.html").waitFor();
  await button("Hide sidebar").click();
  await button("Show sidebar").waitFor();
  await file("preview.css").click();
  await tab("preview.css").waitFor();
  await viewer.locator(".file-viewer-content").filter({ hasText: "background-color" }).waitFor();
  await button("Show sidebar").click();
  await selected(sessionA);

  await switchSession(sessionB);
  await split.waitFor();
  await viewer.locator(".file-viewer-content").filter({ hasText: "background-color" }).waitFor();
  await tab("preview.html").waitFor();
  await file("pick-other.html").click();
  await viewer.locator(".file-viewer-content").filter({ hasText: "other" }).waitFor();
  await button("Single pane").click();
  await split.waitFor({ state: "detached" });
  await viewer.waitFor();
  await switchSession(sessionA);
  await viewer.waitFor({ state: "hidden" });
  await tab("preview.css").waitFor();
  await tab("preview.html").waitFor();
  await tab("pick-other.html").waitFor();
  await button("Split view").click();
  await split.waitFor();
  await viewer.waitFor();
  await page.reload({ waitUntil: "domcontentloaded" });
  await selected(sessionA);
  await split.waitFor();
  assert.equal(await button("Split view").getAttribute("aria-pressed"), "true");
  await button("Single pane").click();
  await split.waitFor({ state: "detached" });
  console.log("PASS: desktop file layout, chat draft, shared tabs, pinned split viewer and persistent layout");
}

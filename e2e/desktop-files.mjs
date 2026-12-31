import assert from "node:assert/strict";
import { join } from "node:path";
import { isHomeEnabled } from "./landing-view.mjs";

// Both sessions share a cwd. Only a session binding should separate their tabs.
export async function checkDesktopFileWorkspace(page, { project, baseURL, sessionA, sessionB }) {
  const bar = page.locator("[data-workspace-bar]");
  const scope = page.locator("select[data-file-scope]");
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
    assert.equal(await composer.count(), 0, "Home hides an existing chat draft");
    await button("Back to workspace").click();
  }
  assert.equal(await composer.inputValue(), "Keep this draft while reading");
  await file("preview.html").click();
  await tab("preview.html").waitFor();
  await viewer.locator(".file-viewer-content").filter({ hasText: "notes" }).waitFor();
  await selected(sessionA);
  const [left, center, right] = await Promise.all([sessions.boundingBox(), viewer.boundingBox(), files.boundingBox()]);
  assert.ok(left && center && right && left.x + left.width <= center.x + 1 && center.x + center.width <= right.x + 1,
    "the file opens between the session list and the right-hand file tree");
  assert.equal(await scope.inputValue(), "project");
  await tab("Session").click();
  await viewer.waitFor({ state: "hidden" });
  assert.equal(await composer.inputValue(), "Keep this draft while reading");
  await composer.fill(initialDraft);
  await tab("preview.html").click();
  await viewer.waitFor();

  // First binding keeps the open file. A second tab belongs to A alone.
  await scope.selectOption("session");
  await tab("preview.html").waitFor();
  await button("Hide sidebar").click();
  await button("Show sidebar").waitFor();
  await file("preview.css").click();
  await tab("preview.css").waitFor();
  await viewer.locator(".file-viewer-content").filter({ hasText: "background-color" }).waitFor();
  await button("Show sidebar").click();
  await selected(sessionA);

  await switchSession(sessionB);
  assert.equal(await scope.inputValue(), "session");
  assert.equal(await tab("preview.css").count(), 0, "B does not inherit A's tabs");
  await file("pick-other.html").click();
  await viewer.locator(".file-viewer-content").filter({ hasText: "other" }).waitFor();
  await switchSession(sessionA);
  await tab("preview.css").waitFor();
  await tab("preview.html").waitFor();
  assert.equal(await tab("pick-other.html").count(), 0, "A does not inherit B's tabs");

  await scope.selectOption("project");
  await tab("preview.css").waitFor({ state: "detached" });
  await tab("preview.html").waitFor();
  await switchSession(sessionB);
  await viewer.waitFor({ state: "hidden" });
  await tab("preview.html").waitFor();
  assert.equal(await tab("pick-other.html").count(), 0, "project tabs are shared across sessions");
  await scope.selectOption("session");
  await tab("pick-other.html").waitFor();
  assert.equal(await tab("preview.html").count(), 0, "returning to B restores its own files");
  await scope.selectOption("project");
  await tab("Session").click();
  console.log("PASS: desktop file layout, persistent session tab, collapsed sidebar and independent file scopes");
}

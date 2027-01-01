import assert from "node:assert/strict";
import { join } from "node:path";
import { isHomeEnabled } from "./landing-view.mjs";

async function checkFileActions(page, files) {
  const actions = files.getByRole("group", { name: "File actions", exact: true });
  const upload = actions.getByRole("button", { name: "Upload to project root", exact: true });
  const uploadMenu = page.getByRole("menu", { name: "Upload to project root", exact: true });
  const more = actions.getByRole("button", { name: "More actions", exact: true });
  const menu = page.getByRole("menu", { name: "File actions", exact: true });
  const refresh = menu.getByRole("menuitem", { name: "Refresh file list" });
  const ignored = menu.getByRole("menuitemcheckbox", { name: "Show ignored files" });
  const focused = (control) => control.and(page.locator(":focus")).waitFor();
  await upload.press("ArrowDown");
  await focused(uploadMenu.getByRole("menuitem", { name: "Upload files", exact: true }));
  await page.keyboard.press("ArrowDown");
  await focused(uploadMenu.getByRole("menuitem", { name: "Upload folder", exact: true }));
  await page.keyboard.press("Escape");
  await uploadMenu.waitFor({ state: "detached" });
  await focused(upload);
  await more.press("ArrowDown");
  await focused(refresh);
  await page.keyboard.press("ArrowDown");
  await focused(ignored);
  const before = await ignored.isChecked();
  await page.keyboard.press("Enter");
  await menu.waitFor({ state: "detached" });
  await focused(more);
  await more.click();
  assert.equal(await ignored.isChecked(), !before);
  await ignored.click();
  await menu.waitFor({ state: "detached" });
  await more.press("ArrowDown");
  await focused(refresh);
  assert.equal(await ignored.isChecked(), before);
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "detached" });
  await focused(more);
}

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
  await page.waitForFunction(() => ["session-sidebar", "file-panel"].every((id) =>
    document.getElementById(id)?.getAnimations().every((animation) => animation.playState !== "running")));

  const rowMetrics = (label) => label.evaluate((el) => ({
    height: el.closest('[data-row-key], [role="treeitem"]').getBoundingClientRect().height,
    fontSize: getComputedStyle(el).fontSize,
  }));
  assert.deepEqual(await rowMetrics(file("preview.html")), await rowMetrics(row(sessionA).locator(".session-tree-title")),
    "file and session rows share a height and label size");
  const background = (panel) => panel.evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.equal(await background(files.locator("#session-sidebar-panel-files")), await background(page.locator("[data-panel-open]")),
    "the file panel uses the workspace background");
  const centerY = (control) => control.evaluate((el) => {
    const { y, height } = el.getBoundingClientRect();
    return y + height / 2;
  });
  const sessionY = await centerY(bar.getByRole("button", { name: "Session", exact: true }));
  const filesY = await centerY(files.getByRole("button", { name: "Files", exact: true }));
  assert.ok(Math.abs(sessionY - filesY) <= 1, "Session and Files controls line up across the header");

  const frame = await page.evaluate(() => {
    const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
    const left = rect(".workspace-sidebar");
    const middle = rect("[data-panel-open]");
    const right = rect("#file-panel");
    return {
      gaps: [middle.left - left.right, right.left - middle.right],
      top: [left.top, middle.top, right.top],
      bottom: [left.bottom, middle.bottom, right.bottom],
      headers: [rect("[data-workspace-bar]").height, rect("#session-sidebar-panel-files > :first-child").height],
    };
  });
  assert.deepEqual(frame.gaps, [8, 8]);
  assert.deepEqual(frame.headers, [34, 34]);
  for (const edge of [frame.top, frame.bottom]) assert.ok(Math.max(...edge) - Math.min(...edge) <= 1);
  await checkFileActions(page, files);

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
  const sessionButton = bar.getByRole("button", { name: "Session", exact: true });
  const fileButton = bar.getByRole("tab", { name: "preview.html", exact: true });
  const checkFocus = async (chatFocused) => {
    assert.equal(await sessionButton.getAttribute("aria-pressed"), String(chatFocused));
    assert.equal(await fileButton.getAttribute("aria-selected"), String(!chatFocused));
  };
  await checkFocus(false);
  await tab("Session").click();
  await checkFocus(true);
  await viewer.waitFor();
  assert.equal(await composer.evaluate(input => document.activeElement === input), true);
  await tab("preview.html").click();
  await checkFocus(false);
  const more = viewer.locator(".file-viewer-toolbar").getByRole("button", { name: "More actions", exact: true });
  await more.click();
  const fileMenu = page.getByRole("menu", { name: "File actions", exact: true });
  await fileMenu.getByText(/preview\.html$/).first().waitFor();
  await fileMenu.getByRole("menuitem", { name: "Download file", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await fileMenu.waitFor({ state: "hidden" });
  await composer.focus();
  await checkFocus(true);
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

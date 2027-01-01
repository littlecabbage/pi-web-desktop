import assert from "node:assert/strict";

/** Desktop files have their own rail. Phones keep the sidebar's Files tab. */
export async function showSidebarFiles(page) {
  const files = page.locator("#session-sidebar-panel-files");
  if (page.viewportSize().width > 640) {
    const rail = page.locator("[data-desktop-files]");
    const show = page.getByRole("button", { name: "Show file panel", exact: true });
    await page.locator("[data-desktop-files]:visible").or(show).first().waitFor();
    if (await show.isVisible()) await show.click();
    const filesButton = rail.getByRole("button", { name: "Files", exact: true });
    await filesButton.waitFor();
    if (await filesButton.getAttribute("aria-pressed") !== "true") await filesButton.click();
  } else {
    const tab = page.getByRole("tab", { name: "Files", exact: true });
    await tab.waitFor();
    if (await tab.getAttribute("aria-selected") !== "true") await tab.click();
  }
  await files.locator(".sidebar-files-body").waitFor({ state: "visible" });
}

/** Open a fresh file using the tree. Desktop starts in Source, mobile in Preview. */
export async function openFilePreview(page, filePath) {
  const mobile = page.viewportSize().width <= 640;
  const showSidebar = page.getByRole("button", { name: "Show sidebar", exact: true });
  if (mobile && await showSidebar.isVisible()) await showSidebar.click();
  await showSidebarFiles(page);
  // File tree titles normalize Windows paths to forward slashes.
  await page.locator("#session-sidebar-panel-files").getByTitle(filePath.replace(/\\/g, "/"), { exact: true }).click();
  if (mobile) return page.locator("#file-panel");
  const viewer = page.locator("[data-workspace-viewer]:visible");
  await viewer.getByRole("button", { name: "Source", exact: true, pressed: true }).waitFor();
  await viewer.getByRole("button", { name: "Preview", exact: true }).click();
  return viewer;
}

/** The Home entry can replace the brand in both layouts. Wait for the actual panel or its tab. */
export async function showSidebarSessions(page) {
  const tab = page.getByRole("tab", { name: "Sessions", exact: true });
  const sessions = page.locator("#session-sidebar-panel-sessions");
  await tab.or(sessions).first().waitFor({ state: "visible" });
  if (await tab.count() && await tab.getAttribute("aria-selected") !== "true") await tab.click();
  await sessions.waitFor({ state: "visible" });
}

/** A resize sets the starting size for fresh tabs, not for a reload of another tab (#2111). */
export async function checkPanelSizes({ browser, base, project }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US" });
  const handle = (page, name) => page.locator(`[data-resize-handle="${name}"]`);
  const sizes = (page) => Promise.all(["sidebar", "right-panel"].map(
    (name) => handle(page, name).getAttribute("aria-valuenow"),
  ));
  // The session list comes only once the panel is open: its arrival must not close it.
  let listGate;
  await context.route(/\/api\/sessions(\?|$)/, async (route) => {
    await listGate;
    await route.continue();
  });
  const load = async (page) => {
    let opened;
    listGate = new Promise((resolve) => { opened = resolve; });
    if (page) await page.reload({ waitUntil: "domcontentloaded" });
    else {
      page = await context.newPage();
      await page.goto(`${base}/?cwd=${encodeURIComponent(project)}`, { waitUntil: "domcontentloaded" });
    }
    await page.locator(".new-session-hero").waitFor();
    await page.locator("[data-desktop-files]").waitFor();
    opened();
    await page.locator("a.session-tree-main").first().waitFor();
    return page;
  };
  try {
    const a = await load();
    const b = await load();
    const initial = await sizes(b);
    // Make room for the chat by shrinking the explorer before growing the sidebar.
    await handle(a, "right-panel").press("ArrowRight");
    await handle(a, "sidebar").press("ArrowRight");
    const resized = await sizes(a);
    resized.forEach((size, i) => assert.notEqual(size, initial[i]));
    await load(b);
    assert.deepEqual(await sizes(b), initial, "even an untouched tab keeps its sizes on reload");
    const fresh = await load();
    assert.deepEqual(await sizes(fresh), resized, "a fresh tab inherits the last explicit sizes");
    await handle(b, "right-panel").press("Enter");
    await load(a);
    assert.deepEqual(await sizes(a), resized, "a reset in another tab does not undo the resize");
  } finally {
    await context.close();
  }
}

/**
 * Tab and Shift+Tab go through a row's buttons, which show only on hover or
 * keyboard focus: a project header's "+" and ⋯, a session row's archive and
 * ⋯. A file's are no Tab stops (an open folder has hundreds), though its menu
 * gives focus back to ⋯. A mouse click leaves none of them showing.
 */
export async function checkRowButtonFocus({ browser, base, session }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US" });
  try {
    const page = await context.newPage();
    await page.goto(`${base}/?session=${session}`, { waitUntil: "domcontentloaded" });
    await page.locator(".session-tree-session.is-selected").waitFor();
    await showSidebarFiles(page);
    await page.locator(".file-tree-row .file-tree-more-action").nth(1).waitFor({ state: "attached" });
    await page.mouse.move(900, 300);

    const walk = async (rowSelector, buttonsPerRow) => {
      // The first two rows' controls, in page order.
      const controls = await page.evaluateHandle((selector) =>
        [...document.querySelectorAll(selector)].slice(0, 2).flatMap((row) => [...row.querySelectorAll("a, button")]), rowSelector);
      const count = await controls.evaluate((list) => list.length);
      assert.equal(count, buttonsPerRow.reduce((sum, n) => sum + n, 0), rowSelector);
      // The control with focus, by its place in the list, and whether it shows.
      const focused = () => controls.evaluate((list) => {
        const active = document.activeElement;
        let shown = true;
        for (let element = active; element; element = element.parentElement) shown &&= getComputedStyle(element).clipPath === "none";
        return { index: list.indexOf(active), shown };
      });
      const steps = async (key, expected) => {
        for (const index of expected) {
          await page.keyboard.press(key);
          assert.deepEqual(await focused(), { index, shown: true }, `${key} to control ${index} of ${rowSelector}`);
        }
      };
      await controls.evaluate((list) => list[0].focus());
      const order = Array.from({ length: count }, (_, i) => i);
      await steps("Tab", order.slice(1));
      await steps("Shift+Tab", order.slice(0, -1).reverse());
      await controls.dispose();
    };
    // A header (its toggle, "+", ⋯) and the session row under it (its link, archive, ⋯).
    await walk(".session-tree-group, .session-tree-group ~ .session-tree-session", [3, 3]);

    const file = page.locator(".file-tree-row").first();
    const more = file.locator(".file-tree-more-action");
    assert.equal(await page.locator(".file-tree-row button").evaluateAll((list) => list.filter((button) => button.tabIndex >= 0).length), 0, "file rows add no Tab stops");
    const tree = page.locator('.file-tree [role="tree"]').first();
    await tree.focus();
    await page.keyboard.press("Home");
    assert.equal(await file.evaluate((row) => row === document.activeElement), true);
    await page.keyboard.press("ArrowDown");
    const second = tree.getByRole("treeitem").nth(1);
    assert.equal(await second.evaluate((row) => row === document.activeElement), true);
    await page.keyboard.press("Shift+F10");
    const actions = page.getByRole("menu", { name: "File actions", exact: true });
    await actions.waitFor();
    await page.keyboard.press("Escape");
    await actions.waitFor({ state: "detached" });
    assert.equal(await second.evaluate((row) => row === document.activeElement), true, "a keyboard menu restores the focused file");
    await page.keyboard.press("ArrowUp");
    assert.equal(await file.evaluate((row) => row === document.activeElement), true);
    await page.keyboard.press("Tab");
    assert.equal(await tree.evaluate((root) => root.contains(document.activeElement)), false, "Tab leaves the tree in one step");
    await file.hover();
    await more.click();
    await page.getByRole("menu", { name: "File actions", exact: true }).waitFor();
    await page.mouse.move(900, 300);
    await page.keyboard.press("Escape");
    await page.getByRole("menu", { name: "File actions", exact: true }).waitFor({ state: "detached" });
    assert.equal(await more.evaluate((element) => element === document.activeElement), true, "a file's menu gives focus back to its ⋯");

    // Focus from a click is not keyboard focus: with the pointer gone, so are the buttons.
    const header = page.locator(".session-tree-group").first();
    const toggle = header.locator(".session-tree-group-toggle");
    const shown = () => header.locator(".session-tree-group-actions").evaluate((element) => getComputedStyle(element).clipPath === "none");
    await toggle.click();
    assert.equal(await shown(), true, "hover shows the header's buttons");
    await page.mouse.move(900, 300);
    assert.equal(await toggle.evaluate((element) => element === document.activeElement), true);
    assert.equal(await shown(), false, "a click leaves the header's buttons hidden");
    console.log("PASS: Tab and Shift+Tab reach a row's buttons but not a file's, a click leaves them hidden");
  } finally {
    await context.close();
  }
}

/**
 * What the browser saved is in the first frame that shows the sidebar: the
 * list's mode, both column widths and the terminal dock. A legacy fold
 * preference must not hide the independent desktop explorer.
 */
export async function checkSavedLayout({ browser, base, project, session }) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 800 }, locale: "en-US" });
  try {
    await context.addInitScript((cwd) => {
      const id = "1".repeat(32);
      localStorage.setItem("pi-web-desktop:sidebar-list-mode", "recent");
      localStorage.setItem("pi-web-desktop:sidebar-files-collapsed", "true");
      localStorage.setItem("pi-web:sidebar-files-placement", "below");
      sessionStorage.setItem("pi-web:sidebar-files-height", "260");
      localStorage.setItem("pi-sidebar-width", "400");
      localStorage.setItem("pi-right-panel-width", "340");
      sessionStorage.setItem("pi-web:terminal-tabs", JSON.stringify({ tabs: [{ id, cwd, n: 1 }], activeId: id, open: true }));
      window.__firstFrame = null;
      window.__projectRows = false;
      const frame = () => {
        const sidebar = document.getElementById("session-sidebar");
        if (sidebar) {
          window.__firstFrame ??= {
            width: Math.round(sidebar.getBoundingClientRect().width),
            files: Math.round(document.getElementById("file-panel").getBoundingClientRect().width),
            terminal: document.querySelector("[data-terminal-dock]:not([hidden])")?.dataset.terminalDock,
          };
          if (sidebar.querySelector("[data-row-key^='group:']")) window.__projectRows = true;
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }, project);
    const page = await context.newPage();
    await page.goto(`${base}/?session=${session.id}`, { waitUntil: "domcontentloaded" });
    await page.getByText(session.text, { exact: true }).waitFor();
    await page.locator("[data-row-key^='recent:']").first().waitFor();
    assert.deepEqual(await page.evaluate(() => window.__firstFrame), { width: 400, files: 340, terminal: "bottom" });
    assert.equal(await page.evaluate(() => window.__projectRows), false, "the list by date never shows as projects first");
    await page.locator("[data-desktop-files] #session-sidebar-panel-files").waitFor();
    assert.equal(await page.locator("#session-sidebar #session-sidebar-panel-files").count(), 0);
    assert.equal(await page.evaluate(() => sessionStorage.getItem("pi-web:sidebar-files-height")), "260");
    await page.locator('[data-terminal-dock="bottom"]').waitFor();
    const historyLength = await page.evaluate(() => history.length);
    await page.locator("#session-sidebar").getByRole("button", { name: "Hide sidebar", exact: true }).click();
    await page.waitForURL(url => url.searchParams.get("sidebar") === "collapsed");
    assert.equal(await page.evaluate(() => history.length), historyLength, "a sidebar toggle replaces the address");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__firstFrame != null);
    assert.equal(await page.evaluate(() => window.__firstFrame.width), 0, "the collapsed sidebar never flashes on reload");
    console.log("PASS: the saved layout and the collapsed URL are respected on the first frame");
  } finally {
    await context.close();
  }
}

/** The independent desktop rail keeps its tree and search across layout changes. */
export async function checkFilesPlacement(page) {
  const bar = page.locator("[data-workspace-bar]");
  const sidebar = page.locator("#session-sidebar");
  const sessions = sidebar.getByRole("region", { name: "Sessions", exact: true });
  const rail = page.locator("[data-desktop-files]");
  const files = rail.getByRole("region", { name: "Files", exact: true });
  await sessions.waitFor();
  await showSidebarFiles(page);
  await files.waitFor();
  assert.equal(await sidebar.locator("#session-sidebar-panel-files, .sidebar-files-resize-handle").count(), 0);
  assert.equal(await sidebar.getByRole("tablist", { name: "Sidebar view" }).count(), 0);
  await page.getByRole("separator", { name: "Resize file panel", exact: true }).waitFor();
  // Returning from the phone layout animates the sidebar back to its desktop width.
  await page.waitForFunction(() => document.getElementById("session-sidebar")
    ?.getAnimations().every((animation) => animation.playState !== "running"));
  const [left, center, right] = await Promise.all([sessions.boundingBox(), bar.boundingBox(), files.boundingBox()]);
  assert.ok(left.x + left.width <= center.x + 1 && center.x + center.width <= right.x + 1,
    "sessions, workspace and file tree occupy separate columns");

  const fileSearch = files.getByRole("button", { name: "Search files", exact: true });
  const fileQuery = files.locator("#file-search-input");
  if (await fileSearch.getAttribute("aria-expanded") !== "true") await fileSearch.click();
  await fileQuery.fill("e2e-placement");
  const tree = await files.locator(".sidebar-files-scroll > *").first().elementHandle();
  await page.locator("#session-sidebar").getByRole("button", { name: "Hide sidebar", exact: true }).click();
  await page.locator("#session-sidebar.sidebar-settled").waitFor({ state: "attached" });
  assert.equal(await fileQuery.isVisible(), true, "the file search remains usable with the session list closed");
  assert.equal(await files.getByRole("button", { name: "Hide file panel", exact: true }).count(), 0);
  await bar.getByRole("button", { name: "Hide file panel", exact: true }).click();
  await rail.waitFor({ state: "hidden" });
  await showSidebarFiles(page);
  assert.equal(await tree.evaluate((element) => element.isConnected), true, "the same file tree reopens");
  assert.equal(await fileQuery.inputValue(), "e2e-placement", "the file search survives both toggles");
  await tree.dispose();
  await fileQuery.fill("");
  await fileSearch.click();
  await fileQuery.waitFor({ state: "detached" });
  await bar.getByRole("button", { name: "Show sidebar", exact: true }).click();
  await sessions.waitFor();
  const git = rail.getByRole("button", { name: /^Changes/ });
  await git.click();
  assert.equal(await git.getAttribute("aria-pressed"), "true");
  await rail.getByRole("region", { name: "Changes", exact: true }).waitFor();
  await showSidebarFiles(page);
  await files.waitFor();

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("navigation", { name: "Settings", exact: true })
    .getByRole("button", { name: "General", exact: true }).click();
  // Appearance stays mounted when we switch back to General. Both use
  // .settings-general, so wait for the Chat heading in the active section.
  await page.getByRole("dialog", { name: "Settings", exact: true })
    .getByRole("heading", { name: "Chat", exact: true }).waitFor();
  assert.equal(await page.getByRole("radio", { name: /^(Below sessions|Separate tab)$/ }).count(), 0,
    "General no longer offers the retired desktop sidebar placements");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "Settings", exact: true }).waitFor({ state: "hidden" });
}

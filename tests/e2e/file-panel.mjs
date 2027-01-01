import assert from "node:assert/strict";
import { openFilePreview } from "./sidebar.mjs";

// Loaded by the page by a relative URL, as a page opened from disk loads it.
export const filePanelStylesheet = "body { background-color: rgb(1, 2, 3); }";

export const filePanelFixture = `<!doctype html><html><head><link rel="stylesheet" href="preview.css"><script>
localStorage.setItem("number", 42);
sessionStorage.setItem("flag", true);
localStorage.setItem("remove", "gone");
localStorage.removeItem("remove");
localStorage.named = "property value";
const named = localStorage.getItem("named");
delete localStorage.named;
let parentDenied = false;
try { window.parent.document.body; } catch (error) { parentDenied = error.name === "SecurityError"; }
document.documentElement.setAttribute("data-storage-result", JSON.stringify({
  local: localStorage.getItem("number"),
  session: sessionStorage.getItem("flag"),
  separate: sessionStorage.getItem("number"),
  removed: localStorage.getItem("remove"),
  length: localStorage.length,
  key: localStorage.key(0),
  named,
  parentDenied,
  origin: self.origin
}));
</script></head><body style="margin:20px;min-height:2400px">
<label>Notes <input id="notes"></label>
<label>Filter <select id="filter"><option>All</option><option>Pending</option></select></label>
<p>HTML preview state must survive layout changes.</p>
<script>window.previewInstance = Math.random();</script></body></html>`;

// Over 256 KB: the source view loads its first chunk, while the preview loads
// the whole page from the preview route. The first script precedes any explicit head.
export const largeStorageFixture = `<!doctype html><!-- <head> in a comment --><html lang="en">
<script>
localStorage.setItem("large", "ready");
sessionStorage.named = "separate";
document.documentElement.dataset.largeStorage = JSON.stringify({
  value: localStorage.getItem("large"),
  session: sessionStorage.getItem("named"),
  mode: document.compatMode
});
</script><body><p>Large HTML preview ready</p><!--${"x".repeat(300 * 1024)}--></body></html>`;

async function returnToSession(page, panel) {
  if (page.viewportSize().width <= 640) {
    await panel.getByRole("button", { name: "Hide file panel", exact: true }).click();
    return;
  }
  await page.locator("[data-workspace-bar]").getByRole("button", { name: "Session", exact: true }).click();
  await panel.waitFor({ state: "hidden" });
}

export async function checkFilePanel(page, filePath) {
  const panel = await openFilePreview(page, filePath);
  const iframe = panel.locator("iframe:visible");
  await iframe.waitFor();
  let frame = await (await iframe.elementHandle()).contentFrame();
  await frame.locator("#notes").waitFor();
  const sandbox = (await iframe.getAttribute("sandbox")).split(" ");
  assert.ok(sandbox.includes("allow-scripts") && !sandbox.includes("allow-same-origin"), "the preview runs scripts in an opaque origin");
  assert.match(await iframe.getAttribute("src"), /^\/api\/html-preview\/[^/]+\/preview\.html$/, "the page loads from the preview route");
  assert.equal(
    await frame.evaluate(() => getComputedStyle(document.body).backgroundColor),
    "rgb(1, 2, 3)",
    "the page's relative stylesheet loads",
  );
  assert.deepEqual(JSON.parse(await frame.locator("html").getAttribute("data-storage-result")), {
    local: "42", session: "true", separate: null, removed: null, length: 1, key: "number",
    named: "property value", parentDenied: true, origin: "null",
  }, "the preview's first script can use both isolated storage objects without accessing its parent");
  await frame.evaluate(() => localStorage.setItem("ephemeral", "preview only"));
  // A narrow viewer in a desktop workspace has the same controls as a phone.
  const toolbar = panel.locator(".file-viewer-toolbar:visible");
  const maxWidth = await toolbar.evaluate((el) => {
    const prior = el.style.maxWidth;
    el.style.maxWidth = "320px";
    return prior;
  });
  try {
    assert.ok(await toolbar.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    const more = toolbar.getByRole("button", { name: "More actions", exact: true });
    await more.click();
    const download = page.getByRole("menuitem", { name: "Download file", exact: true });
    await download.waitFor();
    assert.match(await download.getAttribute("href"), /[?&]type=download/);
    assert.ok(await download.getAttribute("download"));
    await page.keyboard.press("Escape");
    await download.waitFor({ state: "hidden" });
  } finally {
    await toolbar.evaluate((el, previous) => { el.style.maxWidth = previous; }, maxWidth);
  }
  const preview = toolbar.getByRole("button", { name: "Preview", exact: true });
  await preview.click();
  assert.equal(await preview.getAttribute("aria-pressed"), "true", "reselecting a view keeps it open");
  await preview.press("ArrowLeft");
  await page.keyboard.press("Space");
  await toolbar.getByRole("button", { name: "Source", exact: true, pressed: true }).waitFor();
  const source = await panel.locator(".file-viewer-content:visible").innerText();
  assert.ok(source.includes('localStorage.setItem("number", 42)'));
  assert.ok(!source.includes("data-pi-web-polyfill"), "the source view must remain unchanged");
  await panel.getByRole("button", { name: "Preview", exact: true }).click();
  await iframe.waitFor();
  frame = await (await iframe.elementHandle()).contentFrame();
  await frame.locator("#notes").waitFor();
  assert.equal(await frame.evaluate(() => localStorage.getItem("ephemeral")), null, "a remounted preview gets fresh in-memory storage");
  await frame.locator("#notes").fill("Keep this note");
  await frame.locator("#filter").selectOption({ label: "Pending" });
  await frame.evaluate(() => scrollTo(0, 120));
  const instance = await frame.evaluate(() => window.previewInstance);
  if (page.viewportSize().width <= 640) {
    const toggle = panel.getByRole("button", { name: "Expand file panel", exact: true });
    assert.equal(await toggle.isVisible(), false, "Mobile already uses full width");
  } else {
    const bar = page.locator("[data-workspace-bar]");
    const toggle = (name) => bar.getByRole("button", { name, exact: true });
    const width = () => panel.evaluate(async (viewer) => {
      await new Promise(requestAnimationFrame);
      const panels = [...document.querySelectorAll("#session-sidebar, #file-panel")];
      await Promise.all(panels.flatMap((el) => el.getAnimations()).map((animation) => animation.finished.catch(() => {})));
      return viewer.getBoundingClientRect().width;
    });
    const storedWidths = () => page.evaluate(() => [
      localStorage.getItem("pi-sidebar-width"), localStorage.getItem("pi-right-panel-width"),
    ]);
    const assertPreview = async () => {
      assert.equal(await frame.evaluate(() => window.previewInstance), instance);
      assert.equal(await frame.evaluate(() => scrollY), 120);
      assert.equal(await frame.locator("#notes").inputValue(), "Keep this note");
      assert.equal(await frame.locator("#filter").inputValue(), "Pending");
    };
    // Reading width now follows the space between the two collapsible rails.
    await page.locator('[data-resize-handle="right-panel"]').press("ArrowLeft");
    const originalWidth = await width();
    const originalStored = await storedWidths();
    for (let i = 0; i < 2; i++) {
      await toggle("Hide file panel").click();
      const wider = await width();
      assert.ok(wider > originalWidth, "closing the explorer gives its width to the document");
      await page.locator("#session-sidebar").getByRole("button", { name: "Hide sidebar", exact: true }).click();
      assert.ok(await width() > wider, "closing the session list widens the document again");
      await assertPreview();
      await toggle("Show sidebar").press("Enter");
      await toggle("Show file panel").press("Enter");
      assert.equal(await width(), originalWidth);
      assert.deepEqual(await storedWidths(), originalStored);
      await assertPreview();
    }
    // Switching to the chat hides the document without reloading its iframe.
    await returnToSession(page, panel);
    await bar.getByRole("tab", { name: "preview.html", exact: true }).click();
    await iframe.waitFor();
    await assertPreview();
  }
  await returnToSession(page, panel);
  console.log(`PASS: file panel width and preview state at ${page.viewportSize().width}px`);
}

export async function checkLargeHtmlStorage(page, filePath) {
  const served = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.startsWith("/api/html-preview/") && url.pathname.endsWith("/large-storage.html");
  });
  const panel = await openFilePreview(page, filePath);
  assert.equal((await served).status(), 200);
  const iframe = panel.locator('iframe[src*="/api/html-preview/"]:visible');
  await iframe.waitFor();
  const frame = await (await iframe.elementHandle()).contentFrame();
  await frame.getByText("Large HTML preview ready", { exact: true }).waitFor();
  assert.deepEqual(JSON.parse(await frame.locator("html").getAttribute("data-large-storage")), {
    value: "ready", session: "separate", mode: "CSS1Compat",
  });
  await returnToSession(page, panel);
  console.log(`PASS: full-file sandboxed HTML storage preview at ${page.viewportSize().width}px`);
}

// Picking an element in the preview (apps/server/src/http/html-preview-pick.ts). Line numbers
// below are this page's: keep them in step when editing it.
export const elementPickFixture = `<!doctype html>
<html>
<head>
  <title>Pick test</title>
</head>
<body>
  <!-- <div class="card">commented out</div> -->
  <div class="card" id="first" style="padding:12px">
    <p id="p1">First card</p>
    <button id="press" onclick="document.title='clicked'">Press</button>
  </div>
  <p id="loose">loose
  <div id="mount"></div>
  <a id="link" href="pick-other.html">other</a>
  <script>
    var made = document.createElement("button");
    made.id = "made"; made.textContent = "Made by a script";
    document.getElementById("mount").appendChild(made);
    window.sawLineAttributes = document.querySelectorAll("[data-pi-l]").length;
  </script>
</body>
</html>
`;

export const elementPickOtherFixture = `<!doctype html>
<html><body>
<h1 id="other">Other page</h1>
</body></html>
`;

export async function checkElementPick(page, filePath) {
  const panel = await openFilePreview(page, filePath);
  const iframe = panel.locator('iframe[src*="/api/html-preview/"]:visible');
  await iframe.waitFor();
  const frame = await (await iframe.elementHandle()).contentFrame();
  await frame.locator("#first").waitFor();
  assert.equal(await frame.evaluate(() => window.sawLineAttributes), 0, "the page's scripts never see the line attributes");
  assert.equal(await frame.evaluate(() => document.querySelectorAll("[data-pi-l]").length), 0);

  const pick = panel.getByRole("button", { name: "Pick an element", exact: true });
  const composer = page.locator(".chat-input-textarea");
  const pressed = () => pick.getAttribute("aria-pressed");
  // A pick reaches the composer through a message from the frame, a task after the click.
  const expectComposer = async (value, message) => {
    await page.waitForFunction((expected) => document.querySelector(".chat-input-textarea")?.value === expected, value, { timeout: 5_000 })
      .catch(() => {});
    assert.equal(await composer.inputValue(), value, message);
  };
  await composer.fill("");
  await pick.click();
  assert.equal(await pressed(), "true");

  if (page.viewportSize().width <= 640) {
    // A phone has no hover: a tap picks, and the panel gives way to the chat.
    await frame.locator("#p1").click();
    await expectComposer("pick.html:9 ");
    await pick.waitFor({ state: "hidden" });
    await composer.fill("");
    console.log(`PASS: HTML preview element pick at ${page.viewportSize().width}px`);
    return;
  }

  await frame.locator("#press").click();
  assert.equal(await frame.evaluate(() => document.title), "Pick test", "the page never sees a click while picking");
  await expectComposer("pick.html:10 ");
  assert.equal(await pressed(), "false", "one pick ends picking");

  await composer.fill("");
  await pick.click();
  await frame.locator("#made").click();
  await expectComposer("pick.html:13 ", "a script-made element names its nearest tagged ancestor");

  await composer.fill("");
  await pick.click();
  await frame.locator("#p1").click({ modifiers: ["Shift"] });
  assert.equal(await pressed(), "true", "Shift keeps picking");
  await frame.locator("#first").click({ position: { x: 3, y: 3 } });
  await expectComposer("pick.html:9 pick.html:8-11 ");
  assert.equal(await pressed(), "false");

  await composer.fill("");
  await pick.click();
  await frame.locator("#loose").click();
  await expectComposer("pick.html:12 ", "an implied end tag ends on the element's own line");

  // Escape in the page and in Pi Web both leave picking.
  await pick.click();
  await frame.locator("body").press("Escape");
  await panel.getByRole("button", { name: "Pick an element", exact: true, pressed: false }).waitFor();
  await pick.click();
  await page.locator("body").press("Escape");
  assert.equal(await pressed(), "false");

  // After a link inside the preview, a pick names the page shown now.
  await frame.locator("#link").click();
  await frame.waitForURL(/pick-other\.html$/);
  await frame.locator("#other").waitFor();
  await composer.fill("");
  await pick.click();
  await frame.locator("#other").click();
  await expectComposer("pick-other.html:3 ");
  await composer.fill("");

  await panel.getByRole("button", { name: "Source", exact: true }).click();
  // The key goes a frame after the click, with the preview's address: a count
  // taken at once could still find it.
  await pick.waitFor({ state: "detached" });
  await panel.getByRole("button", { name: "Preview", exact: true }).click();
  await returnToSession(page, panel);
  console.log(`PASS: HTML preview element pick at ${page.viewportSize().width}px`);
}

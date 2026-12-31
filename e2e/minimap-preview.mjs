import assert from "node:assert/strict";

// Dots share the rail's pointer target so a drag can cross tightly packed turns.
export async function hoverMinimapTurn(page, node) {
  await node.waitFor();
  const index = await node.getAttribute("data-minimap-node-index");
  const rect = await node.boundingBox();
  assert.ok(rect);
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  const preview = page.locator(`[data-minimap-preview-box][data-minimap-preview-index="${index}"]`);
  await preview.waitFor();
  return preview;
}

export async function checkMinimapPreviewOpensAtReadingTurn(page, { url, lastAnswer }) {
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: viewport.width, height: 1000 });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.getByText(lastAnswer, { exact: true }).waitFor();
  const nodes = page.locator("[data-minimap-node-index]");
  const active = page.locator("[data-minimap-node-active]");
  await page.waitForFunction(() => Number(document.querySelector("[data-minimap-node-active]")?.dataset.minimapNodeIndex) > 0);
  const readingIndex = await active.getAttribute("data-minimap-node-index");
  const last = await nodes.last().boundingBox();
  const rail = await page.locator("[data-turn-rail]").boundingBox();
  assert.ok(last && rail);
  // Entering the empty space below the stack must never preview turn zero (#2244).
  const y = rail.y + rail.height - 6;
  assert.ok(y > last.y + last.height);
  await page.mouse.move(last.x + last.width / 2, y);
  const preview = page.locator("[data-minimap-preview-box]");
  assert.equal(await preview.count(), 0);
  assert.equal(await active.getAttribute("data-minimap-node-index"), readingIndex);
  const card = await hoverMinimapTurn(page, active);
  const bounds = await card.boundingBox();
  assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= 1000);
  assert.equal(await card.getAttribute("data-minimap-preview-index"), readingIndex);
  // Select another dot directly, then return through the reading turn's card.
  const target = Math.floor(Number(readingIndex) / 2);
  await hoverMinimapTurn(page, nodes.nth(target));
  await page.mouse.down();
  await page.mouse.up();
  await page.locator(`[data-minimap-node-active][data-minimap-node-index="${target}"]`).waitFor();
  await hoverMinimapTurn(page, nodes.nth(Number(readingIndex)));
  await card.click();
  await page.locator(`[data-minimap-node-active][data-minimap-node-index="${readingIndex}"]`).waitFor();
  await page.mouse.move(0, 0);
  await preview.waitFor({ state: "detached" });
  await page.setViewportSize(viewport);
  console.log("PASS: dot and card navigation, active turn and hover bounds");
}

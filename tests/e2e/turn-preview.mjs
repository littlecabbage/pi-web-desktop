// node tests/e2e/turn-preview.mjs <installed package> <report directory> [--absent]
import assert from "node:assert/strict";
import { createWriteStream, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { productionBuild, withProductionCli } from "../production-cli.mjs";
import { checkMinimapPreviewOpensAtReadingTurn, hoverMinimapTurn } from "./minimap-preview.mjs";
import { showSidebarSessions } from "./sidebar.mjs";
import { monitorWorkspace, seedWorkspace, viewport } from "./web-workspace.mjs";

const { positionals: [installed, dir], values } = parseArgs({
  allowPositionals: true, options: { absent: { type: "boolean" } },
});
assert.ok(installed && dir, "Expected an installed package and a report directory");
const target = realpathSync(installed);
const present = !values.absent;
const report = { build: productionBuild(target), present, checks: [], errors: [] };
mkdirSync(dir, { recursive: true });
const log = createWriteStream(join(dir, "server.log"));
const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-turn-preview-")));
const capture = (page, name) => page.screenshot({ path: join(dir, name + ".png") });
const button = (node, name) => node.getByRole("button", { name, exact: true });
const lastAnswer = "Answer 39";

function seedTurns() {
  seedWorkspace(home);
  const timestamp = "2026-08-24T00:00:00.000Z";
  const entries = [{ type: "session", id: "turns", version: 3, timestamp, cwd: join(home, "project") }];
  for (let i = 0; i < 40; i++) {
    entries.push({ type: "message", timestamp, id: "u" + i, parentId: i ? "a" + (i - 1) : null,
      message: { role: "user", content: "Prompt " + i } });
    entries.push({ type: "message", timestamp, id: "a" + i, parentId: "u" + i,
      message: { role: "assistant", provider: "e2e", model: "local",
        content: [{ type: "text", text: "## Heading " + i + "\n\nAnswer " + i }] } });
  }
  writeFileSync(join(home, "agent/sessions/demo/2026-08-24T00-00-00-000Z_turns.jsonl"),
    entries.map(entry => JSON.stringify(entry)).join("\n") + "\n");
}

async function checkSettings(page, enable) {
  await button(page, "Settings").click();
  const nav = page.getByRole("navigation", { name: "Settings", exact: true });
  await button(nav, "General").click();
  const option = { name: "turn-preview", exact: true };
  const toggle = page.getByRole("switch", option);
  if (present) {
    assert.equal(await toggle.isChecked(), !enable);
    const [response] = await Promise.all([
      page.waitForResponse(res => res.url().endsWith("/api/components") && res.request().method() === "PUT"),
      toggle.click(),
    ]);
    assert.equal(response.status(), 200);
    await page.getByRole("switch", { ...option, checked: enable, disabled: false }).waitFor();
  } else {
    assert.equal(await toggle.count(), 0);
  }
  await page.keyboard.press("Escape");
  await nav.waitFor({ state: "detached" });
}

async function checkRail(page, visible) {
  await page.locator("[data-turn-rail]").waitFor({ state: visible ? "visible" : "detached" });
  const width = await page.locator(".transcript-rows").evaluate(node =>
    getComputedStyle(node).getPropertyValue("--chat-rail-width").trim());
  assert.equal(width, visible ? "36px" : "0px");
  const padding = await page.locator(".chat-input-shell").evaluate(node => {
    const style = getComputedStyle(node);
    return {
      left: parseFloat(style.paddingLeft),
      right: parseFloat(style.paddingRight),
      gutter: parseFloat(style.getPropertyValue("--chat-scrollbar")) || 0,
    };
  });
  assert.equal(padding.left, 16);
  assert.equal(padding.right, 16 + (visible ? 36 : 0) + padding.gutter);
}

async function checkChat(page, base) {
  const url = base + "/?session=turns";
  const { components } = await (await page.request.get(base + "/api/components")).json();
  assert.equal(components.some(c => c.id === "turn-preview"), present);
  if (present) {
    await checkMinimapPreviewOpensAtReadingTurn(page, { url, lastAnswer });
    await checkRail(page, true);
    const card = await hoverMinimapTurn(page, page.locator("[data-minimap-node-index]").last());
    await card.getByText("40 of 40", { exact: true }).waitFor();
    assert.ok((await card.innerText()).includes(lastAnswer));
    await capture(page, "preview");
    // Compress the dots until the earliest one hits the top padding. The
    // earlier button must remain wholly reachable above the first dot.
    await page.setViewportSize({ width: viewport.width, height: 360 });
    await page.waitForFunction(() => {
      const nodes = document.querySelectorAll("[data-minimap-node-index]");
      return nodes.length > 1 && nodes[1].getBoundingClientRect().y - nodes[0].getBoundingClientRect().y < 14;
    });
    await page.locator("[data-minimap-earlier]").hover();
    await page.locator("[data-minimap-preview-earlier]").filter({ hasText: /15/ }).waitFor();
    await capture(page, "packed-rail");
    const [response] = await Promise.all([
      page.waitForResponse(res => res.url().includes("/api/sessions/turns/context?") && new URL(res.url()).searchParams.has("before")),
      page.locator("[data-minimap-earlier]").click(),
    ]);
    assert.equal(response.status(), 200);
    await page.locator("[data-minimap-node-index='39']").waitFor();
    await page.locator("[data-minimap-earlier]").waitFor({ state: "detached" });
    await page.setViewportSize(viewport);
    report.checks.push("preview, direct and card jumps, active turn, compact rail, earlier page");
  } else {
    await page.goto(url);
    await page.getByText(lastAnswer, { exact: true }).waitFor();
  }
  await checkSettings(page, false);
  await checkRail(page, false);
  await page.reload();
  await page.getByText(lastAnswer, { exact: true }).waitFor();
  await checkRail(page, false);
  await capture(page, "without-rail");
  if (present) {
    await checkSettings(page, true);
    await checkRail(page, true);
  }
  report.checks.push(present ? "disable, reload and re-enable" : "no component, switch or reserved space");

  await page.setViewportSize({ width: 390, height: 844 });
  const trigger = page.locator("[data-mobile-toolbar-minimap]");
  await trigger.click();
  const sheet = page.locator("#chat-minimap-panel");
  await sheet.waitFor();
  await checkRail(page, false);
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached" });
  await trigger.click();
  await button(sheet, "Heading 30").click();
  await sheet.waitFor({ state: "detached" });
  await page.waitForFunction(() => {
    const heading = document.querySelector("[data-entry-id='a30'] h2");
    const scroll = heading?.closest(".overflow-y-auto");
    return scroll && Math.abs(heading.getBoundingClientRect().top
      - scroll.getBoundingClientRect().top - scroll.clientHeight * 0.3) < 5;
  });
  await capture(page, "phone");
  report.checks.push("phone outline, Escape, heading jump");

  await page.setViewportSize(viewport);
  await showSidebarSessions(page);
  await checkRail(page, present);
  await page.keyboard.press("Control+k");
  await page.locator("#session-search-input:focus").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".session-tree-session").filter({ has: page.locator(".session-tree-title", { hasText: /^Platform$/ }) })
    .locator(".session-tree-main").click();
  await page.getByText("Local session ready", { exact: true }).waitFor();
  await capture(page, "session");
  report.checks.push("search shortcut and session switch");
}

try {
  seedTurns();
  await withProductionCli(target, home, async base => {
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      report.chrome = browser.version();
      const page = await browser.newPage({ viewport, locale: "en-US", reducedMotion: "reduce" });
      monitorWorkspace(page, report.errors);
      try {
        await checkChat(page, base);
        assert.deepEqual(report.errors, []);
      } catch (error) {
        await capture(page, "failure").catch(() => {});
        throw error;
      }
    } finally {
      await browser.close();
    }
  }, log);
  console.log("PASS", report.checks.join(", "));
} catch (error) {
  report.failure = String(error);
  throw error;
} finally {
  log.end();
  writeFileSync(join(dir, "summary.json"), JSON.stringify(report, null, 2) + "\n");
  rmSync(home, { recursive: true, force: true });
}

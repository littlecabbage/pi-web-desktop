// node e2e/ai-components.mjs <installed package> <report directory> --prompt
import assert from "node:assert/strict";
import { chooseModel, connectModel, model, modelFixture } from "./ai-model-fixture.mjs";
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { withProductionCli } from "../tests/production-cli.mjs";
import { monitorWorkspace, openFixtureChat, seedWorkspace, session, viewport } from "./web-workspace.mjs";

const [, , target, dir, mode] = process.argv;
assert.ok(target && dir && mode === "--prompt");
mkdirSync(dir, { recursive: true });
const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-ai-")));
const log = createWriteStream(join(dir, "server.log"));
const report = { mode, build: readFileSync(join(target, ".next/BUILD_ID"), "utf8"), calls: [], checks: [], errors: [] };
const button = (node, name) => node.getByRole("button", { name, exact: true });
const capture = (page, name) => page.screenshot({ path: join(dir, name + ".png") });
const prompt = "prompt-optimization";

const { provider, queue, reply } = modelFixture(report);

async function settings(page, section) {
  await button(page, "Settings").click();
  const nav = page.getByRole("navigation", { name: "Settings", exact: true });
  await button(nav, section).click();
  return nav;
}

async function dismiss(page, nav) {
  await page.keyboard.press("Escape");
  await nav.waitFor({ state: "detached" });
}

async function disable(page, id) {
  const nav = await settings(page, "General");
  const toggle = page.getByRole("switch", { name: id, exact: true });
  assert.equal(await toggle.isChecked(), true);
  const [response] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith("/api/components") && res.request().method() === "PUT"),
    toggle.click(),
  ]);
  assert.equal(response.status(), 200);
  await page.getByRole("switch", { name: id, checked: false, disabled: false, exact: true }).waitFor();
  await capture(page, "disabled");
  await dismiss(page, nav);
}

async function denied(page, url, body) {
  const response = await page.evaluate(async ({ url, body }) => (await fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  })).status, { url, body });
  assert.ok([403, 404, 410].includes(response), "Disabled URL returned " + response);
  report.denied = response;
}

async function verifyPrompt(page, editor) {
  const quick = page.getByRole("button", { name: /^Quick rewrite ·/ });
  const menu = button(page, "Prompt optimization");
  const panel = page.getByRole("group", { name: "Prompt optimization" });
  const waitText = text => page.waitForFunction(value => document.querySelector(".chat-input-textarea")?.value === value, text);
  const original = "帮我检查构建";
  const revised = "请检查构建结果。";
  await quick.waitFor();
  await editor.fill("/compact");
  await menu.waitFor({ state: "hidden" });
  await editor.fill(original);
  await quick.waitFor();
  await editor.dispatchEvent("compositionstart");
  await page.locator("button[aria-label^='Quick rewrite ·']:disabled").waitFor();
  await editor.dispatchEvent("compositionend");
  assert.equal(report.calls.length, 0);
  report.checks.push("slash command and composition guarded");

  reply(revised);
  await quick.click();
  await waitText(revised);
  await capture(page, "quick");
  await button(panel, "Undo").click();
  await waitText(original);
  reply("检查构建结果并解释失败原因。");
  await menu.click();
  await panel.getByRole("button", { name: /^Deep rewrite/ }).click();
  await button(panel, "Apply").waitFor();
  assert.equal(await editor.inputValue(), original);
  await capture(page, "review");
  await button(panel, "Apply").click();
  await waitText("检查构建结果并解释失败原因。");
  report.checks.push("quick undo and deep review");

  for (const stop of ["edit", "disable"]) {
    const text = "Late " + stop;
    const release = reply(text, true);
    await editor.fill(original);
    await quick.click();
    await panel.getByText(text, { exact: true }).waitFor();
    try {
      if (stop === "edit") {
        await editor.fill("我刚做了新的编辑");
        await editor.fill(original);
      } else {
        await disable(page, prompt);
        await quick.waitFor({ state: "detached" });
      }
      await panel.waitFor({ state: "detached" });
    } finally {
      release();
    }
    assert.equal(await editor.inputValue(), original);
    report.checks.push("late result blocked after " + stop);
  }
  await denied(page, "/api/prompt-optimization", { mode: "quick", draft: original, sessionId: session, cwd: join(home, "project"), model });
  await editor.press("End");
  await page.keyboard.type("!");
  assert.equal(await editor.inputValue(), original + "!");
  assert.equal(report.calls.length, 4);
  await capture(page, "draft");
}

try {
  seedWorkspace(home);
  await connectModel(provider, home);
  await withProductionCli(realpathSync(target), home, async base => {
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      report.chrome = browser.version();
      const page = await browser.newPage({ viewport, locale: "en-US", reducedMotion: "reduce" });
      monitorWorkspace(page, report.errors);
      await chooseModel(page);
      try {
        const editor = await openFixtureChat(page, base);
        await verifyPrompt(page, editor);
        assert.deepEqual(report.errors, []);
        assert.deepEqual(queue, []);
      } catch (error) {
        await capture(page, "failure").catch(() => {});
        throw error;
      }
    } finally {
      await browser.close();
    }
  }, log);
  console.log("PASS", mode, report.checks, report.calls.length, "controlled model requests");
} catch (error) {
  report.failure = String(error);
  throw error;
} finally {
  log.end();
  provider.close();
  provider.closeAllConnections();
  writeFileSync(join(dir, "summary.json"), JSON.stringify(report, null, 2) + "\n");
  rmSync(home, { recursive: true, force: true });
}

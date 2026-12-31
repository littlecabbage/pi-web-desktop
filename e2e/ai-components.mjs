// node e2e/ai-components.mjs <installed package> <report directory> --prompt|--title
import assert from "node:assert/strict";
import { chooseModel, connectModel, model, modelFixture } from "./ai-model-fixture.mjs";
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { withProductionCli } from "../tests/production-cli.mjs";
import { monitorWorkspace, openFixtureChat, seedWorkspace, session, viewport } from "./web-workspace.mjs";

const [, , target, dir, mode] = process.argv;
assert.ok(target && dir && ["--prompt", "--title"].includes(mode));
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

async function verifyTitle(page) {
  const id = "session-title-model";
  const generated = "Build review";
  const manual = "My manual name";
  const endpoint = "/api/sessions/" + session;
  const selected = page.locator('.session-tree-main[aria-current="true"] .session-tree-title');
  const generate = button(page, "Generate title");
  const waitCall = async count => {
    for (const deadline = Date.now() + 15000; report.calls.length < count; await delay(20)) {
      assert.ok(Date.now() < deadline, "Title generation never reached controlled model");
    }
  };
  const verifyName = async title => {
    await selected.filter({ hasText: title }).waitFor();
    assert.equal(await selected.innerText(), title);
  };
  await generate.waitFor();
  const nav = await settings(page, "Personalization");
  await button(page, "Session title model").waitFor();
  const installed = await page.evaluate(async () => (await (await fetch("/api/components")).json()).components);
  if (!installed.some(c => c.id === prompt && c.enabled)) assert.equal(await button(page, "Quick rewrite").count(), 0);
  await dismiss(page, nav);
  reply(generated);
  await generate.click();
  await verifyName(generated);
  await page.reload({ waitUntil: "domcontentloaded" });
  await verifyName(generated);
  await capture(page, "generated");
  report.checks.push("title persisted across reload");

  const switchRelease = reply("Old session reply", true);
  await generate.click();
  await waitCall(2);
  await page.locator(".session-tree-main").filter({ hasText: "Other fixture" }).click();
  await verifyName("Other fixture");
  switchRelease();
  await page.locator(".session-tree-main").filter({ hasText: generated }).click();
  await verifyName(generated);
  report.checks.push("session switch during generation");

  const manualRelease = reply("Conflicting title", true);
  await generate.click();
  await waitCall(3);
  await selected.click({ button: "right" });
  await page.getByRole("menuitem", { name: /^Rename/ }).click();
  const editor = page.getByRole("textbox", { name: "Rename", exact: true });
  await editor.fill(manual);
  const [patch] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith(endpoint) && res.request().method() === "PATCH"),
    editor.press("Enter"),
  ]);
  assert.ok(patch.ok());
  await verifyName(manual);
  manualRelease();
  await button(page, "Generating...").waitFor({ state: "hidden" });
  await verifyName(manual);
  await capture(page, "manual");
  report.checks.push("concurrent manual title retained");

  const disableRelease = reply("Late title", true);
  await page.getByRole("button", { name: /^(Generate title|Generation failed|Title updated)$/ }).click();
  await waitCall(4);
  await disable(page, id);
  disableRelease();
  await denied(page, endpoint + "/auto-name", { model });
  await page.reload({ waitUntil: "domcontentloaded" });
  await verifyName(manual);
  await page.getByText("Local session ready", { exact: true }).first().waitFor();
  assert.equal(await generate.count(), 0);
  assert.equal(await page.locator(".session-tree-title").filter({ hasText: "Other fixture" }).count(), 1);
  assert.equal(report.calls.length, 4);
  await capture(page, "retained");
  report.checks.push("disabled action absent and manual name retained");
}

try {
  seedWorkspace(home);
  if (mode === "--title") {
    const prefix = join(home, "agent/sessions/demo/2026-08-23T00-00-00-000Z_");
    const other = readFileSync(prefix + session + ".jsonl", "utf8").replace('"id":"platform"', '"id":"other"').replace("Platform", "Other fixture");
    writeFileSync(prefix + "other.jsonl", other);
  }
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
        if (mode === "--prompt") await verifyPrompt(page, editor);
        else await verifyTitle(page);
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

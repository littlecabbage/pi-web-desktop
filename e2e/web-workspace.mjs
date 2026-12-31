// node e2e/web-workspace.mjs <installed package> <report directory>
import { isHomeEnabled } from "./landing-view.mjs";
import assert from "node:assert/strict";
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { withProductionCli } from "../tests/production-cli.mjs";
import { showSidebarFiles } from "./sidebar.mjs";

export const session = "platform";
export const viewport = { width: 1440, height: 900 };
const message = "Local session ready";
const note = "Local workspace file";
const button = (node, name) => node.getByRole("button", { name, exact: true });

export function seedWorkspace(home) {
  const cwd = join(home, "project");
  const agent = join(home, "agent");
  const file = join(cwd, "note.txt");
  mkdirSync(join(agent, "sessions/demo"), { recursive: true });
  mkdirSync(cwd);
  writeFileSync(file, note + "\n");
  const timestamp = "2026-08-23T00:00:00.000Z";
  const entries = [
    { type: "session", id: session, version: 3, timestamp, cwd },
    { type: "message", id: "u", parentId: null, timestamp, message: { role: "user", content: "Platform" } },
    { type: "message", id: "a", parentId: "u", timestamp, message: { role: "assistant", provider: "e2e", model: "local", content: message } },
  ];
  writeFileSync(join(agent, "sessions/demo/2026-08-23T00-00-00-000Z_platform.jsonl"), entries.map(e => JSON.stringify(e)).join("\n") + "\n");
  writeFileSync(join(agent, "models.json"), JSON.stringify({
    providers: {
      e2e: { baseUrl: "http://127.0.0.1:9/v1", api: "openai-completions", apiKey: "fixture", models: [{ id: "local", name: "Local fixture" }] },
    },
  }));
  return file;
}

export function monitorWorkspace(page, errors) {
  page.setDefaultTimeout(20000);
  page.on("pageerror", error => errors.push(error.message));
  const resource = request => ["script", "image", "stylesheet", "font"].includes(request.resourceType());
  page.on("response", response => {
    if (response.status() >= 400 && resource(response.request())) errors.push(response.status() + " " + response.url());
  });
  page.on("requestfailed", request => {
    if (resource(request) && request.failure()?.errorText !== "net::ERR_ABORTED") {
      errors.push(request.failure()?.errorText + " " + request.url());
    }
  });
}

// A real keystroke only reaches a ready, focused editor. fill() would refocus it.
export async function openFixtureChat(page, base) {
  const response = await page.goto(base + "/?session=" + session, { waitUntil: "domcontentloaded" });
  assert.equal(response.status(), 200);
  await page.waitForFunction(text => {
    const input = document.activeElement;
    return input?.classList.contains("chat-input-textarea") && !input.disabled && !input.readOnly
      && input.checkVisibility() && document.querySelector(".transcript-rows")?.innerText.includes(text);
  }, message);
  await page.keyboard.type("pi");
  const editor = page.locator(".chat-input-textarea:visible");
  assert.equal(await editor.inputValue(), "pi");
  return editor;
}

async function verify(page, base, file, dir) {
  const capture = name => page.screenshot({ path: join(dir, name + ".png") });
  const home = await isHomeEnabled(base);
  await page.goto(base);
  if (home) await page.locator("#home-heading").waitFor();
  await page.locator(".chat-input-textarea:visible").waitFor();
  if (!home) assert.equal(await page.locator("#home-heading").count(), 0);
  await capture(home ? "home" : "workspace");

  const editor = await openFixtureChat(page, base);
  await capture("chat");
  await showSidebarFiles(page);
  await page.locator("#session-sidebar-panel-files").getByTitle(file.replaceAll("\\", "/"), { exact: true }).click();
  await page.locator("[data-workspace-viewer]:visible").getByText(note, { exact: false }).first().waitFor();
  await capture("file");
  await button(page.locator("[data-workspace-bar]"), "Session").click();
  assert.equal(await editor.inputValue(), "pi");

  await button(page.locator(".chat-input-controls"), "Open workspace terminal").click();
  const terminal = page.locator(".terminal-panel:visible");
  await terminal.locator(".is-ready").waitFor();
  await terminal.locator(".xterm-helper-textarea").focus();
  await page.keyboard.type("echo $((21 * 207))");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector(".terminal-panel .xterm-rows")?.textContent.includes("4347"));
  await capture("terminal");
  await button(page.locator("[data-terminal-dock]"), "Hide terminal").click();

  await button(page, "Settings").click();
  const nav = page.getByRole("navigation", { name: "Settings", exact: true });
  await button(nav, "Appearance & theme").click();
  const group = page.getByRole("radiogroup", { name: "Appearance mode" });
  await group.getByRole("radio", { name: "Dark", exact: true }).locator("..").click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark" && getComputedStyle(document.documentElement).colorScheme === "dark");
  await capture("dark");
  await button(nav, "General").click();
  await page.getByRole("radio", { name: /简体中文/ }).click();
  await button(page.getByRole("navigation", { name: "设置", exact: true }), "常规").waitFor();
  await capture("zh-CN");
  await page.keyboard.press("Escape");
  await editor.waitFor();
  assert.equal(await editor.inputValue(), "pi");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.activeElement?.classList.contains("chat-input-textarea"));
  await button(page, "设置").waitFor();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  await page.keyboard.type("2");
  assert.equal(await editor.inputValue(), "pi2");
  await page.evaluate(() => document.fonts.ready);
  const assets = await page.evaluate(() => ({
    failedImages: [...document.images].filter(image => image.complete && image.src && !image.naturalWidth).map(image => image.src),
    stylesheets: document.styleSheets.length,
    theme: document.documentElement.dataset.theme,
    locale: document.documentElement.lang,
  }));
  assert.deepEqual(assets.failedImages, []);
  assert.ok(assets.stylesheets > 0);
  await capture("restored");
  return assets;
}

async function run() {
  const target = realpathSync(process.argv[2]);
  const dir = process.argv[3];
  mkdirSync(dir, { recursive: true });
  const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-ready-")));
  const log = createWriteStream(join(dir, "server.log"));
  const report = { build: readFileSync(join(target, ".next/BUILD_ID"), "utf8"), errors: [] };
  try {
    const file = seedWorkspace(home);
    await withProductionCli(target, home, async base => {
      const browser = await chromium.launch({ channel: "chrome" });
      try {
        report.chrome = browser.version();
        const page = await browser.newPage({ viewport, locale: "en-US", colorScheme: "light", reducedMotion: "reduce" });
        monitorWorkspace(page, report.errors);
        try {
          report.assets = await verify(page, base, file, dir);
          assert.deepEqual(report.errors, []);
        } catch (error) {
          await page.screenshot({ path: join(dir, "failure.png") }).catch(() => {});
          throw error;
        }
      } finally {
        await browser.close();
      }
    }, log);
    console.log("PASS startup, chat, file, terminal, settings, dark theme, language, draft, keyboard focus and resources");
  } catch (error) {
    report.failure = String(error);
    throw error;
  } finally {
    log.end();
    writeFileSync(join(dir, "summary.json"), JSON.stringify(report, null, 2) + "\n");
    rmSync(home, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await run();

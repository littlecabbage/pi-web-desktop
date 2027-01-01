// node tests/contracts/p5-1-compare.mjs <installed CLI> <web dist> [--core] [--smoke] [--vite-baseline]
// By default the baseline is the P3.5 CLI with its bundled font and home navigation.
import assert from "node:assert/strict";
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";
import { monitorWorkspace, openFixtureChat, seedWorkspace, viewport } from "../e2e/web-workspace.mjs";
import { showSidebarFiles } from "../e2e/sidebar.mjs";
import { withProductionCli } from "../production-cli.mjs";

const [installed, dist] = process.argv.slice(2, 4).map(path => realpathSync(path));
const core = process.argv.includes("--core");
const rounds = process.argv.includes("--smoke") ? 1 : 10;
const root = resolve(import.meta.dirname, "../../test-results/p5-1");
mkdirSync(root, { recursive: true });
const artifacts = mkdtempSync(join(root, core ? "core-" : "full-"));
const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-vite-")));
const log = createWriteStream(join(artifacts, "server.log"));
const report = { installed, dist, core, rounds, viteBaseline: process.argv.includes("--vite-baseline"), node: process.version, samples: [], errors: [], checks: [] };
const button = (page, name) => page.getByRole("button", { name, exact: true });
const screenshot = (page, name) => page.screenshot({ path: join(artifacts, name + ".png") });
console.log(artifacts);

async function measure(browser, side, base, round) {
  const page = await browser.newPage({ viewport, locale: "en-US", reducedMotion: "reduce" });
  const scripts = new Map();
  page.on("request", request => {
    if (request.resourceType() === "script") scripts.set(request.url(), request);
  });
  monitorWorkspace(page, report.errors);
  try {
    const start = performance.now();
    await openFixtureChat(page, base);
    const readyMs = performance.now() - start;
    const requested = [...scripts.values()];
    const files = [];
    for (const request of requested) {
      const response = await request.response();
      assert.ok(response?.ok(), request.url());
      await response.finished();
      const responseBodySize = await page.evaluate(url => performance.getEntriesByName(url)
        .reduce((bytes, entry) => Math.max(bytes, entry.encodedBodySize), 0), request.url());
      assert.ok(responseBodySize > 0, request.url() + " size " + responseBodySize);
      files.push({ path: new URL(request.url()).pathname, encoding: response.headers()["content-encoding"], bytes: responseBodySize });
    }
    const bytes = files.reduce((total, file) => total + file.bytes, 0);
    report.samples.push({ side, round, readyMs, bytes, files });
    console.log(side, round, Math.round(readyMs), bytes);
  } finally {
    if (report.errors.length) await screenshot(page, "timing-failed").catch(() => {});
    await page.close();
  }
}

function compare(key, budget) {
  function median(name) {
    const sorted = report.samples.filter(s => s.side === name).map(s => s[key]).sort((a, b) => a - b);
    assert.equal(sorted.length, rounds);
    return (sorted[Math.floor((rounds - 1) / 2)] + sorted[Math.floor(rounds / 2)]) / 2;
  }
  const baseline = median("baseline");
  const candidate = median("candidate");
  const delta = candidate - baseline;
  const limit = budget(baseline);
  return { baseline, candidate, delta, limit, passed: delta <= limit };
}

async function workspace(browser, base, file, mobile, baseline = false) {
  const legacy = baseline && !report.viteBaseline;
  const size = mobile ? { width: 390, height: 844 } : viewport;
  const tag = (baseline ? "baseline-" : "") + (mobile ? "phone" : "desktop");
  const context = await browser.newContext({ viewport: size, locale: "en-US", colorScheme: "light", reducedMotion: "reduce" });
  await context.addInitScript(() => {
    localStorage.setItem("pi-theme", "dark");
    window.firstTheme = new Promise(resolve => {
      const first = () => document.body ? resolve(document.documentElement.dataset.theme) : requestAnimationFrame(first);
      requestAnimationFrame(first);
    });
  });
  const page = await context.newPage();
  monitorWorkspace(page, report.errors);
  page.on("console", msg => { if (msg.type() === "error") report.errors.push(msg.text()); });
  const editor = page.locator(".chat-input-textarea:visible");
  const url = base + "/?session=platform";
  const heading = page.locator("#home-heading");
  const content = page.locator(".transcript-rows").getByText("Local session ready", { exact: true });
  const draft = tag + " draft";
  try {
    await page.goto(base);
    if (!core) await heading.waitFor();
    await editor.waitFor();
    assert.equal(await page.evaluate(() => window.firstTheme), "dark");
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (legacy) {
      const font = await page.evaluate(async () => {
        const family = getComputedStyle(document.documentElement).getPropertyValue("--font-noto-mono");
        const faces = await document.fonts.load("14px " + family, "abc");
        return faces.some(face => face.status === "loaded");
      });
      assert.equal(font, true);
    } else {
      const mono = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--font-mono-default"));
      assert.match(mono, /Menlo.*Monaco.*Consolas/);
    }
    await screenshot(page, tag + "-start");
    if (core) {
      assert.equal(await heading.count(), 0);
      assert.equal(await button(page, "Home").count(), 0);
    } else if (legacy) {
      await button(page, "Back to workspace").click();
      await heading.waitFor({ state: "detached" });
    } else {
      assert.equal(await button(page, "Back to workspace").count(), 0);
    }
    await page.goto(url);
    await content.waitFor();
    await editor.fill(draft);
    await screenshot(page, tag + "-chat");
    await page.reload({ waitUntil: "domcontentloaded" });
    await content.waitFor();
    assert.equal(await editor.inputValue(), draft);
    const other = await context.newPage();
    monitorWorkspace(other, report.errors);
    await other.goto(url, { waitUntil: "domcontentloaded" });
    await other.locator(".transcript-rows").waitFor();
    assert.equal(await other.locator(".chat-input-textarea:visible").inputValue(), draft);
    await other.close();
    await page.bringToFront();
    await page.goBack({ waitUntil: "domcontentloaded" });
    assert.equal(new URL(page.url()).searchParams.get("session"), null);
    await (core ? editor : heading).waitFor();
    await page.goForward({ waitUntil: "domcontentloaded" });
    await content.waitFor();
    assert.equal(await editor.inputValue(), draft);
    assert.equal(new URL(page.url()).searchParams.get("session"), "platform");
    if (mobile && await button(page, "Show sidebar").isVisible()) await button(page, "Show sidebar").click();
    await showSidebarFiles(page);
    await page.locator("#session-sidebar-panel-files").getByTitle(file.replaceAll("\\", "/"), { exact: true }).click();
    const viewer = page.locator(mobile ? "#file-panel" : "[data-workspace-viewer]:visible");
    await button(viewer, "Edit").click();
    const text = "edited on " + tag;
    await viewer.locator("textarea.file-text-editor").fill(text);
    const [saved] = await Promise.all([
      page.waitForResponse(res => res.request().method() === "POST" && res.url().includes("/api/files/")),
      button(viewer, "Save").click(),
    ]);
    assert.equal(saved.status(), 200);
    assert.equal(readFileSync(file, "utf8").trim(), text);
    await screenshot(page, tag + "-saved");
    await page.reload({ waitUntil: "domcontentloaded" });
    await content.waitFor();
    assert.equal(await editor.inputValue(), draft);
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
    if (!legacy) {
      const worker = await page.evaluate(async () => (await navigator.serviceWorker.ready).active.scriptURL);
      const version = await page.locator('meta[name="pi-web-build"]').getAttribute("content");
      assert.equal(new URL(worker).searchParams.get("v"), version);
      await page.evaluate(() => localStorage.setItem("pi-locale", "zh-CN"));
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator('html[lang="zh-CN"]').waitFor();
      await content.waitFor();
      assert.equal(await editor.inputValue(), draft);
    }
    report.checks.push(tag + " startup, theme, local font, deep link, two-tab draft, refresh, Back/Forward, file edit, PWA");
  } catch (error) {
    console.error(error, page.url(), report.errors);
    await screenshot(page, tag + "-failure").catch(() => {});
    throw error;
  } finally {
    await context.close();
  }
}

try {
  const file = seedWorkspace(home);
  await withProductionCli(installed, home, async baseline => {
    // Only the API and runtime manifest come from the legacy service.
    const server = await preview({
      configFile: false, root: resolve(dist, ".."), build: { outDir: dist },
      preview: { host: "127.0.0.1", port: 0, strictPort: true, proxy: { "/api": { target: baseline }, "/manifest.webmanifest": { target: baseline } } },
    });
    const candidate = "http://127.0.0.1:" + server.httpServer.address().port;
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      report.chrome = browser.version();
      for (let round = 1; round <= rounds; round++) {
        const order = round % 2 ? ["baseline", "candidate"] : ["candidate", "baseline"];
        for (const side of order) await measure(browser, side, side === "baseline" ? baseline : candidate, round);
      }
      report.S = compare("readyMs", b => Math.max(200, b * 0.1));
      report.Z = compare("bytes", b => b * 0.15);
      console.log({ S: report.S, Z: report.Z });
      for (const mobile of [false, true]) {
        if (!core) await workspace(browser, baseline, file, mobile, true);
        await workspace(browser, candidate, file, mobile);
      }
      assert.deepEqual(report.errors, []);
      if (rounds > 1) assert.ok(report.S.passed && report.Z.passed);
      console.log("PASS", report.checks);
    } finally {
      await browser.close();
      server.httpServer.closeAllConnections();
      await server.close();
    }
  }, log);
} catch (error) {
  report.failure = String(error);
  throw error;
} finally {
  log.end();
  writeFileSync(join(artifacts, "summary.json"), JSON.stringify(report, null, 2) + "\n");
  rmSync(home, { recursive: true, force: true });
}

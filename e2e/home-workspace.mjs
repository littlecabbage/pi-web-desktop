// node e2e/home-workspace.mjs <installed production package> [--baseline|--absent]
import assert from "node:assert/strict";
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { withProductionCli } from "../tests/production-cli.mjs";
import { landingSettings } from "./landing-view.mjs";
import { monitorWorkspace, openFixtureChat, seedWorkspace, session, viewport } from "./web-workspace.mjs";

const target = realpathSync(process.argv[2]);
const baseline = process.argv.includes("--baseline");
const absent = process.argv.includes("--absent");
const mode = baseline ? "baseline" : absent ? "absent" : "installed";
const directory = resolve(import.meta.dirname, "../test-results/p3-5");
mkdirSync(directory, { recursive: true });
const artifacts = mkdtempSync(join(directory, mode + "-"));
const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-home-")));
const log = createWriteStream(join(artifacts, "server.log"));
const report = { mode, errors: [], checks: [], failed: [], enter: [], resume: [] };
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const capture = (page, name) => page.screenshot({ path: join(artifacts, name + ".png") });
const release = () => writeFileSync(join(home, "project/release"), "");
const linked = "Another local session";
const draft = "Unsent local scratchpad";

function seed() {
  seedWorkspace(home);
  const sessions = join(home, "agent/sessions/demo");
  const path = join(sessions, "2026-08-23T00-00-00-000Z_platform.jsonl");
  const [header, user, reply] = readFileSync(path, "utf8").trim().split("\n").map(x => JSON.parse(x));
  function save(path, entries) {
    writeFileSync(path, entries.map(e => JSON.stringify(e)).join("\n") + "\n");
  }
  save(join(sessions, "2026-08-23T00-00-01-000Z_linked.jsonl"), [
    { ...header, id: "linked" }, { ...user, message: { ...user.message, content: "Another" } },
    { ...reply, message: { ...reply.message, content: linked } },
  ]);
  const history = [header];
  for (let index = 0; index < 70; index++) {
    history.push(
      { ...user, id: "u" + index, parentId: index ? "a" + (index - 1) : null,
        message: { ...user.message, content: "Local prompt " + index } },
      { ...reply, id: "a" + index, parentId: "u" + index,
        message: { ...reply.message, content: index === 69 ? reply.message.content : "Local answer " + index } },
    );
  }
  save(path, history);
  // The real shell session finishes only when the transcript has been hidden.
  writeFileSync(join(home, "project/wait.sh"),
    "for i in {1..600}; do if test -f release; then echo Finished; exit 0; fi; sleep 0.1; done; exit 1\n");
}

// Measure from the trusted click through the first frame with an interactive card or composer.
async function transition(page, action, selector) {
  await action.evaluate((element, selector) => {
    window.readyAt = null;
    element.addEventListener("click", () => {
      const start = performance.now();
      function observe() {
        const target = document.querySelector(selector);
        if (target && !target.disabled && !target.readOnly &&
            target.checkVisibility({ visibilityProperty: true, opacityProperty: true })) {
          const { x, y, width, height } = target.getBoundingClientRect();
          if (target.contains(document.elementFromPoint(x + width / 2, y + height / 2))) {
            window.readyAt = performance.now() - start;
            return;
          }
        }
        requestAnimationFrame(observe);
      }
      requestAnimationFrame(observe);
    }, { capture: true, once: true });
  }, selector);
  await action.click();
  return (await page.waitForFunction(() => window.readyAt)).jsonValue();
}

async function timings(page) {
  for (let round = 0; round <= 30; round++) {
    let step = "enter";
    try {
      const enter = await transition(page, button(page, "Home"), 'section[aria-labelledby="home-heading"] a[href="?session=platform"]');
      step = "resume";
      const resume = await transition(page, button(page, "Back to workspace"), ".chat-input-textarea");
      if (round) {
        report.enter.push(enter);
        report.resume.push(resume);
      }
    } catch (error) {
      report.failed.push({ round, step, error: String(error) });
      throw error;
    }
  }
  for (const key of ["enter", "resume"]) {
    const samples = report[key].toSorted((a, b) => a - b);
    report[key + "P95"] = samples[Math.ceil(samples.length * 0.95) - 1];
  }
}

async function returning(page, editor) {
  await button(page, "Home").click();
  await button(page, "Search all sessions").click();
  await page.waitForFunction(() => document.activeElement?.id === "session-search-input");
  await button(page, "Back to workspace").click();
  await editor.waitFor();
  report.checks.push("search focus");
  await editor.fill("!bash wait.sh");
  await Promise.all([
    page.waitForResponse(async res => new URL(res.url()).pathname === "/api/agent/running"
      && (await res.json()).runningSessionIds.includes(session)),
    button(page, "Send").click(),
    button(page, "Stop").waitFor(),
  ]);
  await editor.fill(draft);
  const mounted = await editor.elementHandle();
  const transcript = page.locator(".scrollbar-subtle.overflow-y-auto:visible").filter({ has: page.locator(".transcript-rows") });
  const before = await transcript.evaluate(el => new Promise(resolve => {
    el.scrollTop = Math.floor((el.scrollHeight - el.clientHeight) / 2);
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(el.scrollTop)));
  }));
  assert.ok(before > 20);
  await button(page, "Home").click();
  await page.locator("#home-heading").waitFor();
  assert.equal(await editor.count(), 0);
  assert.equal(await mounted.evaluate(el => el.isConnected), true);
  release();
  await page.waitForFunction(id => JSON.parse(localStorage.getItem("pi-web:unread-session-ids") || "{}")[id], session);
  await page.waitForFunction(() => window.chimeClaims > 0);
  await capture(page, "covered");
  await landingSettings(page, true).click();
  const nav = page.getByRole("navigation", { name: "Settings", exact: true });
  await button(nav, "General").click();
  await page.getByRole("switch", { name: "home", checked: true, exact: true }).click();
  await page.getByRole("switch", { name: "home", checked: false, disabled: false, exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await nav.waitFor({ state: "detached" });
  await editor.waitFor();
  assert.equal(await editor.evaluate((el, original) => el === original, mounted), true);
  assert.equal(await editor.inputValue(), draft);
  assert.equal(new URL(page.url()).searchParams.get("session"), session);
  assert.equal(await button(page, "Home").count(), 0);
  assert.equal(await page.evaluate(() => sessionStorage.getItem("pi-web-desktop:home")), "");
  await page.waitForFunction(id => !JSON.parse(localStorage.getItem("pi-web:unread-session-ids") || "{}")[id], session);
  report.scroll = { before, after: await transcript.evaluate(el => el.scrollTop) };
  assert.ok(Math.abs(report.scroll.after - before) <= 2, JSON.stringify(report.scroll));
  report.chimeClaims = await page.evaluate(() => window.chimeClaims);
  assert.equal(report.chimeClaims, 1);
  await capture(page, "resumed");
  report.checks.push("hidden completion, one claim, unread then read, same editor, draft and scroll after disable");
}

async function localWorkspace(page, base, editor) {
  await page.evaluate(() => sessionStorage.setItem("pi-web-desktop:home", "/"));
  await page.goto(base + "/?session=linked", { waitUntil: "domcontentloaded" });
  const message = page.locator(".transcript-rows").getByText(linked, { exact: true });
  await message.waitFor();
  await page.reload({ waitUntil: "domcontentloaded" });
  await message.waitFor();
  assert.equal(await page.locator("#home-heading").count(), 0);
  assert.equal(await button(page, "Home").count(), 0);
  await button(page, "Dark").click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await page.locator(".sidebar-new-button").click();
  await page.waitForURL(url => url.searchParams.get("cwd") === join(home, "project"));
  await editor.fill(draft);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.activeElement?.classList.contains("chat-input-textarea"));
  assert.equal(await editor.inputValue(), draft);
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  await capture(page, "new");
  report.checks.push("stale marker, linked chat, reload, theme and new draft");
}

async function check(browser, base) {
  if (!baseline) {
    const { components } = await (await fetch(base + "/api/components")).json();
    assert.equal(components.some(item => item.id === "home"), !absent);
    if (components.some(item => item.id === "remote-machines" && item.enabled)) {
      const result = await fetch(base + "/api/components", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: "remote-machines", protocol: 1, enabled: false }),
      });
      assert.equal(result.status, 200);
    }
  }
  const page = await browser.newPage({ viewport, locale: "en-US", reducedMotion: "reduce", colorScheme: "light" });
  monitorWorkspace(page, report.errors);
  await page.addInitScript(id => {
    window.chimeClaims = 0;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      setItem.call(this, key, value);
      if (key === "pi-web-desktop:done-chimes" && JSON.parse(value)[id]) window.chimeClaims++;
    };
  }, session);
  try {
    const editor = await openFixtureChat(page, base);
    if (!absent) await timings(page);
    if (!baseline) {
      if (!absent) await returning(page, editor);
      await localWorkspace(page, base, editor);
    }
    assert.deepEqual(report.errors, []);
  } catch (error) {
    await capture(page, "failure").catch(() => {});
    throw error;
  }
}

try {
  seed();
  await withProductionCli(target, home, async base => {
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      report.chrome = browser.version();
      await check(browser, base);
    } finally {
      release();
      await browser.close();
    }
  }, log);
  console.log("PASS", mode, report.checks, { enterP95: report.enterP95, resumeP95: report.resumeP95 });
} catch (error) {
  report.failure = String(error);
  throw error;
} finally {
  log.end();
  writeFileSync(join(artifacts, "summary.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(artifacts);
  rmSync(home, { recursive: true, force: true });
}

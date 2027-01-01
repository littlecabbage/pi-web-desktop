// node tests/e2e/remote-machines.mjs <installed production package> [--absent]
import { repositoryRoot } from "../helpers/paths.mjs";
import assert from "node:assert/strict";
import { createWriteStream, globSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { withProductionCli } from "../production-cli.mjs";
import { openFixtureChat, seedWorkspace, session, viewport } from "./web-workspace.mjs";

const target = realpathSync(process.argv[2]);
const absent = process.argv.includes("--absent");
const directory = join(repositoryRoot, "test-results/p3-1");
mkdirSync(directory, { recursive: true });
const artifacts = mkdtempSync(join(directory, absent ? "absent-" : "installed-"));
const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-machine-test-")));
const log = createWriteStream(join(artifacts, "server.log"));
const report = { absent, errors: [], cycles: [], checks: [] };
const id = "remote-machines";
const key = "pi-web-desktop:machines:v1";
const imported = { name: "Deferred", icon: "desktop", address: "https://deferred.invalid", mode: "embed" };
const loopback = "http://127.0.0.2:30220";
const separate = "http://127.0.0.2:30221";
const machines = [
  { name: "Offline", icon: "server", address: "https://offline.invalid", mode: "embed" },
  { name: "Preview", icon: "cloud", address: "https://preview.invalid", mode: "embed" },
  { name: "External", icon: "laptop", address: "https://external.invalid", mode: "tab" },
  { name: "Embedded", icon: "server", address: loopback, mode: "embed" },
  { name: "Separate", icon: "desktop", address: separate, mode: "desktopWindow" },
];
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const capture = (page, name) => page.screenshot({ path: join(artifacts, name + ".png") });

async function exercise(browser, base) {
  const context = await browser.newContext({ viewport, locale: "en-US", reducedMotion: "reduce" });
  await context.tracing.start({ screenshots: true, snapshots: true });
  await context.addInitScript(({ key, machines }) => {
    if (window !== window.top) return;
    window.previewWindows = [];
    window.piDesktopTunnel = (component, address) => window.previewWindows.push([component, address]);
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify(machines));
      localStorage.setItem("pi-web-desktop:settings-navigation", JSON.stringify({ section: "machines" }));
    }
  }, { key, machines });
  // Reserved origins stay inside the test. Check failure, iframe and tab behavior independently.
  await context.route(/^(https:\/\/[a-z]+\.invalid|http:\/\/127\.0\.0\.2:3022[01])\//, route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has("heartbeat") || url.hostname === "offline.invalid") return route.abort("connectionrefused");
    return route.fulfill({ contentType: "text/html", body: "<main>Remote fixture</main>" });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const probes = [];
  page.on("pageerror", error => report.errors.push(error.message));
  page.on("request", req => {
    const url = new URL(req.url());
    if (url.searchParams.has("heartbeat")) probes.push({ origin: url.origin, at: Date.now() });
  });
  const cdp = await context.newCDPSession(page);
  const countListeners = async () => {
    const { result } = await cdp.send("Runtime.evaluate", {
      expression: "[getEventListeners(window).online?.length ?? 0, getEventListeners(document).visibilitychange?.length ?? 0, getEventListeners(window).storage?.length ?? 0]",
      includeCommandLineAPI: true, returnByValue: true,
    });
    return result.value;
  };
  const settings = page.getByRole("navigation", { name: "Settings", exact: true });
  const rail = page.locator('nav[aria-label="Machines"]').first();
  const toggle = page.getByRole("switch", { name: id, exact: true });
  const latency = page.getByRole("switch", { name: "Only highlight machine latency on issues" });
  const general = button(settings, "General");
  const remote = button(settings, "Remote machines");
  const local = page.locator("[data-local-sidebar]");
  const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const permission = async expected => {
    const response = await fetch(base + "/api/components?id=" + id + "&protocol=1&capability=tunnel", { method: "HEAD" });
    assert.equal(response.status, expected);
  };
  async function closeSettings() {
    await page.keyboard.press("Escape");
    await settings.waitFor({ state: "detached" });
  }
  async function switchTo(enabled) {
    await toggle.click();
    await page.getByRole("switch", { name: id, checked: enabled, disabled: false, exact: true }).waitFor();
    await rail.waitFor({ state: enabled ? "attached" : "detached" });
    await latency.waitFor({ state: enabled ? "attached" : "detached" });
    await remote.waitFor({ state: enabled ? "attached" : "detached" });
    await permission(enabled ? 204 : 403);
  }
  async function noMachineUi() {
    assert.equal(await rail.count(), 0);
    assert.equal(await remote.count(), 0);
    assert.equal(await latency.count(), 0);
    assert.equal(await page.locator("iframe[title=Preview]").count(), 0);
    assert.equal(await local.evaluate(element => {
      // The workspace border is outside the space available to sidebar slots.
      const parent = element.parentElement;
      const box = parent.getBoundingClientRect();
      const area = element.getBoundingClientRect();
      return area.height > 0 && area.width > 0
        && Math.abs(area.left - box.left - parent.clientLeft) < 1
        && Math.abs(area.top - box.top - parent.clientTop) < 1
        && Math.abs(area.width - parent.clientWidth) < 1
        && Math.abs(area.height - parent.clientHeight) < 1;
    }), true, "Disabled slot reserved sidebar space");
  }
  async function importWhileUnavailable() {
    page.once("dialog", dialog => dialog.accept());
    const data = { format: "pi-web-desktop/browser", version: 1, id: "c".repeat(32),
      drafts: [{ key: "pending", at: 1, text: "Usable immediately" }], machines: [imported], title: null, home: false };
    await page.locator('input[accept="application/json,.json"]').setInputFiles({
      name: "private.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)),
    });
    await page.getByText(/Pending machines/).waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("pi-web-desktop:draft:pending")).text), "Usable immediately");
    assert.deepEqual(await saved(), machines);
    report.checks.push("draft imported, machine deferred");
  }
  try {
    const editor = await openFixtureChat(page, base);
    const initialEditor = await editor.elementHandle();
    const initialList = await local.locator(".session-tree-scroll:visible").first().elementHandle();
    const stop = button(page, "Stop");
    const draft = "Unsent local draft";
    const running = async () => {
      const res = await fetch(base + "/api/agent/" + session + "?systemPrompt=0");
      assert.ok(res.ok);
      const snapshot = await res.json();
      // The live session stays available after the shell command stops.
      assert.equal(snapshot.running, true);
      return snapshot.state.isBashRunning;
    };
    const checkLocal = async () => {
      assert.equal(await editor.evaluate((element, original) => element === original, initialEditor), true);
      assert.equal(await initialList.evaluate(element => element.isConnected), true);
      assert.equal(await editor.inputValue(), draft);
      assert.equal(await running(), true);
    };
    if (!absent) {
      await rail.getByRole("button", { name: /Offline.*Unreachable/ }).waitFor();
      await permission(204);
      await rail.getByRole("button", { name: /Preview/ }).click();
      await page.frameLocator("iframe[title=Preview]").getByText("Remote fixture").waitFor();
      assert.equal(await button(page, "Desktop window").count(), 0);
      await capture(page, "01-iframe");
      await page.keyboard.press("Escape");
      await page.locator("iframe[title=Preview]").waitFor({ state: "detached" });
      await rail.getByRole("button", { name: /Embedded/ }).click();
      await page.frameLocator("iframe[title=Embedded]").getByText("Remote fixture").waitFor();
      assert.deepEqual(await page.evaluate(() => window.previewWindows), []);
      await button(page, "Desktop window").click();
      await page.keyboard.press("Escape");
      await page.locator("iframe[title=Embedded]").waitFor({ state: "detached" });
      await rail.getByRole("button", { name: /Separate/ }).click();
      assert.equal(await page.locator("iframe[title=Separate]").count(), 0);
      assert.deepEqual(await page.evaluate(() => window.previewWindows), [[id, loopback], [id, separate]]);
      report.checks.push("loopback embed, manual window and configured window through simulated desktop bridge");
      const [popup] = await Promise.all([
        context.waitForEvent("page"),
        rail.getByRole("link", { name: /External/ }).click(),
      ]);
      await popup.getByText("Remote fixture").waitFor();
      assert.equal(await popup.evaluate(() => window.opener), null);
      await popup.close();
      await page.bringToFront();
      report.checks.push("offline, iframe, external tab");
    } else {
      await permission(404);
    }

    // Keep a real local task running across activation changes. No model credentials are needed.
    await editor.fill("!sleep 120");
    await button(page, "Send").click();
    await stop.waitFor();
    await editor.fill(draft);
    await button(page, "Settings").click();
    await settings.waitFor();
    if (!absent) {
      assert.equal(await remote.getAttribute("aria-current"), "page");
      await capture(page, "02-settings");
    } else {
      assert.equal(await general.getAttribute("aria-current"), "page");
      assert.equal(await toggle.count(), 0);
    }
    await general.click();
    if (absent) {
      await noMachineUi();
      await importWhileUnavailable();
      await checkLocal();
      assert.deepEqual(probes, []);
    } else {
      assert.equal(await latency.isChecked(), true);
      await latency.click();
      let baseline;
      for (let cycle = 1; cycle <= 5; cycle++) {
        await switchTo(false);
        await noMachineUi();
        await checkLocal();
        const before = probes.length;
        if (cycle === 1) {
          await importWhileUnavailable();
          await capture(page, "03-disabled");
          const started = Date.now();
          await delay(61_000);
          report.disabledMs = Date.now() - started;
          report.disabledProbes = probes.length - before;
        }
        await page.evaluate(() => window.dispatchEvent(new Event("online")));
        await delay(100);
        assert.equal(probes.length, before, "Disabled component kept polling");
        const off = await countListeners();
        baseline ??= off;
        assert.deepEqual(off, baseline);
        await switchTo(true);
        await checkLocal();
        assert.equal(await latency.isChecked(), false);
        assert.deepEqual(await saved(), [...machines, imported]);
        await rail.locator('button[aria-label*="Deferred"]').waitFor({ state: "attached" });
        const on = await countListeners();
        assert.deepEqual(on, off.map(n => n + 1));
        report.cycles.push({ cycle, off, on });
      }
      report.checks.push("five disable/enable cycles, two 30s heartbeats, one listener per event");
    }
    await closeSettings();
    await checkLocal();
    await stop.click();
    await stop.waitFor({ state: "hidden" });
    assert.equal(await running(), false);
    assert.equal(await editor.inputValue(), draft);
    await capture(page, "04-stopped");
    report.checks.push("local command, draft, editor and session list preserved, stop succeeded");
    assert.deepEqual(report.errors, []);
  } catch (error) {
    await capture(page, "failure").catch(() => {});
    throw error;
  } finally {
    report.probes = probes;
    await context.tracing.stop({ path: join(artifacts, "trace.zip") });
    await context.close();
  }
}

let browser;
try {
  console.error("Machine component evidence", artifacts);
  const assets = globSync("apps/web/dist/assets/**/*.{css,js}", { cwd: target });
  assert.ok(assets.length > 0, "Missing packaged frontend assets");
  const machineAssets = assets.filter(file => {
    const text = readFileSync(join(target, file), "utf8");
    return file.endsWith(".css") ? text.includes("--machine-sheet") : text.includes("pi-quiet-machine-latency");
  });
  assert.equal(machineAssets.some(file => file.endsWith(".js")), !absent);
  assert.equal(machineAssets.some(file => file.endsWith(".css")), !absent);
  report.machineAssets = machineAssets;
  seedWorkspace(home);
  browser = await chromium.launch({ channel: "chrome" });
  report.chrome = browser.version();
  await withProductionCli(target, home, base => exercise(browser, base), log);
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  report.failure = error.stack;
  throw error;
} finally {
  await browser?.close();
  writeFileSync(join(artifacts, "report.json"), JSON.stringify(report, null, 2) + "\n");
  log.end();
  rmSync(home, { recursive: true, force: true });
}

// node e2e/service-worker.mjs <previous installed package> <candidate installed package> [results]
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { productionBuild, testEnvironment, withProductionCli } from "../tests/production-cli.mjs";
import { seedWorkspace, session, viewport } from "./web-workspace.mjs";

const [, , previous, candidate, output = "test-results/p6-4/service-worker"] = process.argv;

function installation(path) {
  const target = realpathSync(path);
  const dist = join(target, "apps/web/dist");
  const html = readFileSync(join(dist, "index.html"), "utf8");
  const version = html.match(/name="pi-web-build" content="([^"]+)"/)?.[1];
  assert.ok(version, "Expected a versioned browser build");
  return { target, dist, version, build: productionBuild(target) };
}

const before = installation(previous);
const after = installation(candidate);
assert.notEqual(before.version, after.version, "Use two different web builds");
mkdirSync(output, { recursive: true });
const out = mkdtempSync(join(output, "run-"));
console.log(out);
const log = createWriteStream(join(out, "server.log"));
const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-offline-")));
const draft = "Unsent across an offline reload";
const report = { started: new Date().toISOString(), command: process.argv, runs: [], errors: [] };
const digest = data => createHash("sha256").update(data).digest("hex");

async function ready(page, version) {
  await page.locator(".transcript-rows").getByText("Local session ready", { exact: true }).waitFor();
  const input = page.locator(".chat-input-textarea:visible");
  await input.waitFor();
  assert.equal(await page.locator('meta[name="pi-web-build"]').getAttribute("content"), version);
  // waitForFunction polls truthiness synchronously. A Promise resolving to
  // false is itself truthy, so poll the actual controller state directly.
  await page.waitForFunction(version => {
    const controller = navigator.serviceWorker.controller;
    return controller?.state === "activated" && controller.scriptURL === new URL("/sw.js?v=" + version, location.href).href;
  }, version);
  return input;
}

async function cacheSnapshot(page, run) {
  const asset = await page.locator('script[type="module"][src]').first().getAttribute("src");
  assert.match(asset, /^\/assets\/[\w.-]+\.js$/);
  const cacheName = "pi-web-desktop-static-" + run.version;
  const expected = [cacheName, "unrelated"];
  assert.deepEqual((await page.evaluate(() => caches.keys())).sort(), expected);
  // cacheFirst writes asynchronously after it sends a resource to the browser.
  await page.evaluate(async path => {
    const response = await fetch(path);
    if (!response.ok) throw new Error("Failed to load " + path);
    await response.arrayBuffer();
  }, asset);
  for (const deadline = Date.now() + 5000; ; await delay(50)) {
    if (await page.evaluate(async ({ asset, cacheName }) => Boolean(await caches.match(asset, { cacheName })), { asset, cacheName })) break;
    assert.ok(Date.now() < deadline, "Worker did not cache the current entry");
  }
  const snapshot = await page.evaluate(async name => {
    const cache = await caches.open(name);
    const urls = (await cache.keys()).map(request => new URL(request.url).pathname);
    return { keys: await caches.keys(), urls, worker: navigator.serviceWorker.controller.scriptURL };
  }, cacheName);
  assert.deepEqual(snapshot.keys.sort(), expected);
  assert.ok(snapshot.urls.includes("/offline.html"));
  assert.ok(snapshot.urls.includes(asset));
  assert.ok(snapshot.urls.every(path => path.startsWith("/assets/") || path.startsWith("/icons/") || path === "/offline.html"),
    "Session, API and manifest data must stay out of the static cache");
  return { ...snapshot, asset };
}

async function offlineCycle(page, base, run, label) {
  const url = base + "/?session=" + session;
  await page.goto(url);
  const input = await ready(page, run.version);
  if (label === "before") {
    await page.evaluate(() => caches.open("unrelated").then(() => true));
    await input.fill(draft);
    await page.waitForFunction(text => JSON.parse(localStorage.getItem("pi-web-desktop:draft:platform"))?.text === text, draft);
  } else {
    assert.equal(await input.inputValue(), draft);
  }
  const cache = await cacheSnapshot(page, run);
  const row = { label, base, ...run, cache };
  report.runs.push(row);
  await page.screenshot({ path: join(out, label + "-online.png") });
  await page.context().setOffline(true);
  try {
    const response = await page.reload({ waitUntil: "load" });
    assert.ok(response.fromServiceWorker(), "Offline page was not served by the worker");
    assert.equal(response.status(), 200);
    assert.equal(page.url(), url);
    assert.equal(digest(await response.body()), digest(readFileSync(join(run.dist, "offline.html"))));
    await page.getByRole("heading", { name: "Pi Web Desktop is offline" }).waitFor();
    const previousAsset = report.runs[0].cache.asset;
    const retired = existsSync(join(run.dist, previousAsset)) ? null : previousAsset;
    const state = await page.evaluate(async ({ asset, retired }) => {
      const reply = await fetch(asset);
      const digest = await crypto.subtle.digest("SHA-256", await reply.arrayBuffer());
      const offlineRequest = path => fetch(path, { cache: "no-store" }).then(() => false, () => true);
      return {
        online: navigator.onLine,
        assetHash: [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, "0")).join(""),
        apiUnavailable: await offlineRequest("/api/sessions"),
        manifestUnavailable: await offlineRequest("/manifest.webmanifest"),
        retiredAssetUnavailable: retired && await offlineRequest(retired),
      };
    }, { asset: cache.asset, retired });
    assert.equal(state.online, false);
    if (retired) assert.equal(state.retiredAssetUnavailable, true);
    assert.equal(state.apiUnavailable, true);
    assert.equal(state.manifestUnavailable, true);
    assert.equal(state.assetHash, digest(readFileSync(join(run.dist, cache.asset))));
    row.offline = { fromWorker: true, ...state };
    await page.screenshot({ path: join(out, label + "-offline.png") });
  } finally {
    await page.context().setOffline(false);
  }
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  const restored = await ready(page, run.version);
  assert.equal(page.url(), url);
  assert.equal(await restored.inputValue(), draft);
  assert.equal(await page.evaluate(async () => navigator.onLine && (await fetch("/api/sessions")).ok), true);
  assert.deepEqual((await page.evaluate(() => caches.keys())).sort(), cache.keys);
  row.restored = true;
  await page.screenshot({ path: join(out, label + "-restored.png") });
}

let browser;
let page;
try {
  seedWorkspace(home);
  browser = await chromium.launch({ channel: "chrome", env: { ...process.env, ...testEnvironment(home) } });
  report.chrome = browser.version();
  const context = await browser.newContext({ viewport, locale: "en-US", reducedMotion: "reduce" });
  let port = 0;
  for (const [label, run] of [["before", before], ["after", after]]) {
    await withProductionCli(run.target, home, async base => {
      port = Number(new URL(base).port);
      page = await context.newPage();
      page.setDefaultTimeout(20000);
      page.on("pageerror", error => report.errors.push(error.message));
      page.on("console", message => {
        if (message.text().includes("Failed to register the ")) report.errors.push(message.text());
      });
      await offlineCycle(page, base, run, label);
      await page.close();
    }, log, {}, port);
  }
  assert.equal(report.runs[0].base, report.runs[1].base);
  assert.deepEqual(report.errors, []);
  report.passed = true;
} catch (error) {
  report.errors.push(error.stack);
  if (page && !page.isClosed()) {
    report.worker = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return {
        document: document.querySelector('meta[name="pi-web-build"]')?.content,
        controller: navigator.serviceWorker.controller?.scriptURL,
        active: registration?.active?.scriptURL,
        waiting: registration?.waiting?.scriptURL,
        installing: registration?.installing?.scriptURL,
        caches: await caches.keys(),
      };
    }).catch(() => null);
    await page.screenshot({ path: join(out, "failure.png") }).catch(() => {});
  }
  throw error;
} finally {
  report.finished = new Date().toISOString();
  writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2) + "\n");
  await browser?.close();
  log.end();
  rmSync(home, { recursive: true, force: true });
}

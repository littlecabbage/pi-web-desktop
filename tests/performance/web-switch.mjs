// node tests/performance/web-switch.mjs <installed baseline> <installed candidate> <report directory> [--smoke]
import assert from "node:assert/strict";
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { connectModel, modelFixture, prepareConversation } from "../e2e/ai-model-fixture.mjs";
import { showSidebarSessions } from "../e2e/sidebar.mjs";
import { monitorWorkspace, seedWorkspace, viewport } from "../e2e/web-workspace.mjs";
import { productionBuild, withProductionCli } from "../production-cli.mjs";

const [, , before, after, dir, option] = process.argv;
assert.ok(before && after && dir && realpathSync(before) !== realpathSync(after));
const rounds = option === "--smoke" ? 4 : 30;
const turns = 300;
const chunks = 24;
mkdirSync(dir, { recursive: true });
const log = createWriteStream(join(dir, "server.log"));
const report = { rounds, turns, chunks };
const stats = values => {
  const sorted = values.toSorted((a, b) => a - b);
  return { median: (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2, p95: sorted[Math.ceil(.95 * sorted.length) - 1] };
};

function seed(home) {
  seedWorkspace(home);
  prepareConversation(home);
  const path = id => join(home, "agent/sessions/demo/2026-08-23T00-00-00-000Z_" + id + ".jsonl");
  const [header, user, assistant] = readFileSync(path("platform"), "utf8").trim().split("\n").map(s => JSON.parse(s));
  for (const id of ["platform", "second"]) {
    const entries = [{ ...header, id }];
    for (let i = 0; i < turns; i++) {
      entries.push({ ...user, id: "u" + i, parentId: i ? "a" + (i - 1) : null,
        message: { ...user.message, content: "Session " + id + " question " + i } });
      entries.push({ ...assistant, id: "a" + i, parentId: "u" + i,
        message: { ...assistant.message, content: [{ type: "text", text: "Answer " + id + " " + i }] } });
    }
    writeFileSync(path(id), entries.map(entry => JSON.stringify(entry)).join("\n") + "\n");
  }
}

// Locate the owner of the chat container in this production build. V8 counts
// real calls regardless of minification. No profiler runs during latency samples.
async function measureStream(page, cdp, queue, data) {
  const begin = Promise.withResolvers();
  const gate = Promise.withResolvers();
  queue.push({ text: "Stream begin", gate, async stream(send) {
    await begin.promise;
    for (let i = 1; i <= chunks; i++) {
      await delay(70);
      send(" part" + i);
    }
  } });
  try {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.startPreciseCoverage", { callCount: true, detailed: false });
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const rows = page.locator(".chat-transcript");
    await rows.getByText("Stream begin", { exact: true }).waitFor();
    await delay(250);
    const { result } = await cdp.send("Profiler.takePreciseCoverage");
    const script = result.find(js => js.url === data.chatScript);
    const at = data.chatOffset;
    assert.ok(script && at >= 0, "Missing ChatWindow marker");
    const owner = script.functions.map(f => f.ranges[0])
      .filter(r => r.startOffset <= at && r.endOffset > at)
      .sort((a, b) => (a.endOffset - a.startOffset) - (b.endOffset - b.startOffset))[0];
    assert.ok(owner?.count > 0, "ChatWindow must render when sending");
    data.startRenders = owner.count;
    await page.evaluate(() => {
      window.streamChanges = 0;
      let last = "";
      const rows = document.querySelector(".chat-transcript");
      const observer = new MutationObserver(() => {
        const text = rows.textContent.match(/Stream begin(?: part\d+)+/)?.[0];
        if (!text || text === last) return;
        window.streamChanges++;
        last = text;
      });
      observer.observe(rows, { childList: true, subtree: true, characterData: true });
      window.disconnectObserver = () => observer.disconnect();
    });
    begin.resolve();
    await rows.getByText("Stream begin" + Array.from({ length: chunks }, (_, i) => " part" + (i + 1)).join("")).waitFor();
    const middle = await cdp.send("Profiler.takePreciseCoverage");
    const ranges = middle.result.find(js => js.scriptId === script.scriptId)?.functions.map(f => f.ranges[0]);
    data.middleRenders = ranges?.find(r => r.startOffset === owner.startOffset && r.endOffset === owner.endOffset)?.count ?? 0;
    data.streamChanges = await page.evaluate(() => {
      window.disconnectObserver();
      return window.streamChanges;
    });
    assert.ok(data.streamChanges >= chunks / 2 && data.middleRenders < data.streamChanges / 2, JSON.stringify(data));
  } finally {
    begin.resolve();
    gate.resolve();
    await cdp.send("Profiler.stopPreciseCoverage");
    await cdp.send("Profiler.disable");
  }
  await page.getByRole("button", { name: "Stop", exact: true }).waitFor({ state: "hidden" });
}

async function exercise(browser, side, target) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-switch-")));
  const data = report[side] = { build: productionBuild(target), api: {}, switches: [], heapMiB: [], errors: [] };
  const fixture = { calls: [] };
  const { provider, queue } = modelFixture(fixture);
  try {
    seed(home);
    await connectModel(provider, home);
    await withProductionCli(realpathSync(target), home, async base => {
      const page = await browser.newPage({ viewport, locale: "en-US", reducedMotion: "reduce" });
      monitorWorkspace(page, data.errors);
      const cdp = await page.context().newCDPSession(page);
      const scripts = [];
      page.on("response", response => {
        if (response.request().resourceType() === "script") scripts.push(response);
      });
      const count = req => {
        const path = new URL(req.url()).pathname;
        if (!path.startsWith("/api/")) return;
        const key = req.method() + " " + path.replace(/\/(platform|second)\b/, "/:id");
        data.api[key] = (data.api[key] || 0) + 1;
      };
      await page.goto(base + "/?session=platform", { waitUntil: "domcontentloaded" });
      await page.locator(".transcript-rows").getByText("Answer platform " + (turns - 1)).waitFor();
      await showSidebarSessions(page);
      for (const response of scripts) {
        const offset = (await response.text()).indexOf("chat-content relative flex h-full");
        if (offset < 0) continue;
        data.chatScript = response.url();
        data.chatOffset = offset;
        break;
      }
      const heap = async () => {
        await cdp.send("HeapProfiler.collectGarbage");
        data.heapMiB.push((await cdp.send("Runtime.getHeapUsage")).usedSize / 1048576);
      };
      for (let i = -2; i < rounds; i++) {
        if (i === 0) page.on("request", count);
        if (i >= 0 && i % 5 === 0) await heap();
        const id = i % 2 ? "platform" : "second";
        await page.evaluate(tail => {
          window.switchMs = 0;
          document.addEventListener("click", () => {
            const start = performance.now();
            function inspect() {
              if (document.querySelector(".transcript-rows")?.textContent.includes(tail)) {
                window.switchMs = performance.now() - start;
              } else requestAnimationFrame(inspect);
            }
            requestAnimationFrame(inspect);
          }, { once: true, capture: true });
        }, "Answer " + id + " " + (turns - 1));
        await page.locator(".session-tree-main").filter({ hasText: "Session " + id }).click();
        await page.waitForFunction(() => window.switchMs > 0);
        if (i >= 0) data.switches.push(await page.evaluate(() => window.switchMs));
        await delay(230);
      }
      page.off("request", count);
      await heap();
      data.switchMs = stats(data.switches);
      for (const key of ["GET /api/agent/:id/events", "GET /api/sessions/:id"]) {
        assert.ok(data.api[key] > 0 && data.api[key] <= rounds, key + " " + JSON.stringify(data.api));
      }
      const editor = page.locator(".chat-input-textarea:visible");
      await editor.focus();
      await cdp.send("Input.imeSetComposition", { text: "中文", selectionStart: 2, selectionEnd: 2 });
      // IME consumes Enter before the browser can insert a newline. Send
      // the raw key events, then let the composition commit its own text.
      const enter = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 };
      await cdp.send("Input.dispatchKeyEvent", { ...enter, type: "rawKeyDown" });
      await cdp.send("Input.dispatchKeyEvent", { ...enter, type: "keyUp" });
      assert.equal(await editor.inputValue(), "中文");
      await cdp.send("Input.insertText", { text: "中文" });
      await page.evaluate(() => {
        window.inputMs = [];
        document.querySelector(".chat-input-textarea").addEventListener("input", () => {
          const start = performance.now();
          requestAnimationFrame(() => window.inputMs.push(performance.now() - start));
        });
      });
      const text = "abcdefghijklmnopqrstuvwxyz123456";
      await page.keyboard.type(text, { delay: 35 });
      await page.waitForFunction(n => window.inputMs.length === n, text.length);
      assert.equal(await editor.inputValue(), "中文" + text);
      assert.equal(fixture.calls.length, 0, "Enter during IME composition must not submit");
      data.input = await page.evaluate(() => window.inputMs);
      data.inputMs = stats(data.input);
      await measureStream(page, cdp, queue, data);
      assert.equal(fixture.calls.length, 1);
      assert.deepEqual(data.errors, []);
      await page.close();
    }, log);
  } finally {
    provider.close();
    provider.closeAllConnections();
    rmSync(home, { recursive: true, force: true });
  }
}

const browser = await chromium.launch({ channel: "chrome" });
try {
  report.chrome = browser.version();
  await exercise(browser, "baseline", before);
  await exercise(browser, "candidate", after);
  const { baseline, candidate } = report;
  report.medianChange = candidate.switchMs.median / baseline.switchMs.median - 1;
  console.log({ baseline: baseline.switchMs, candidate: candidate.switchMs, change: report.medianChange });
} finally {
  writeFileSync(join(dir, "report.json"), JSON.stringify(report, null, 2) + "\n");
  log.end();
  await browser.close();
}

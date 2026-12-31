// node tests/performance/browser-client.mjs <installed baseline> <candidate> [--smoke]
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { loadavg, platform, release, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { chromium } from "playwright";
import { connectModel, modelFixture, prepareConversation } from "../../e2e/ai-model-fixture.mjs";
import { openFixtureChat, seedWorkspace, viewport } from "../../e2e/web-workspace.mjs";
import { withProductionCli } from "../production-cli.mjs";

const [, , before, after, mode] = process.argv;
const smoke = mode === "--smoke";
const rounds = smoke ? 2 : 30;
const directory = "test-results/p4-1/performance";
mkdirSync(directory, { recursive: true });
const out = mkdtempSync(join(directory, "run-"));
const log = createWriteStream(join(out, "server.log"));
const report = {
  rounds, smoke, failures: 0, started: new Date().toISOString(), os: platform() + " " + release(),
  arch: process.arch, node: process.version, load: loadavg(), command: process.argv,
  time: "Chrome Send click to matching SSE text_delta from an isolated loopback provider",
  memory: "CLI tree plus separate Google Chrome tree per arm, after each turn and during one held response",
};
console.log(out);

const run = promisify(execFile);
async function rss(pids) {
  const { stdout } = await run("ps", ["-axo", "pid=,ppid=,rss="]);
  const rows = stdout.trim().split("\n").map(line => line.trim().split(/\s+/).map(Number));
  function sum(pid) {
    const self = rows.find(([id]) => id === pid);
    assert.ok(self, "Missing process " + pid);
    return rows.filter(([, parent]) => parent === pid).reduce((total, [child]) => total + sum(child), self[2]);
  }
  return pids.reduce((total, pid) => total + sum(pid), 0) / 1024;
}

async function open(target, name, work) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-client-perf-")));
  const server = await chromium.launchServer({ channel: "chrome" });
  const browser = await chromium.connect(server.wsEndpoint());
  const fixture = { calls: [] };
  const { provider, reply, queue } = modelFixture(fixture);
  const result = report[name] = {
    target, build: readFileSync(join(target, ".next/BUILD_ID"), "utf8").trim(),
    chrome: browser.version(), ms: [], rssMiB: [],
  };
  try {
    seedWorkspace(home);
    prepareConversation(home);
    await connectModel(provider, home);
    await withProductionCli(realpathSync(target), home, async (base, pid) => {
      const page = await browser.newPage({ viewport, locale: "en-US", reducedMotion: "reduce" });
      page.setDefaultTimeout(15000);
      await page.addInitScript(() => {
        document.addEventListener("click", () => { window.started = performance.now(); }, true);
        window.EventSource = class extends EventSource {
          constructor(url, options) {
            super(url, options);
            if (!String(url).includes("/api/agent/platform/events")) return;
            this.addEventListener("message", event => {
              const at = performance.now();
              const row = JSON.parse(event.data);
              if (row.type === "message_update" && row.assistantMessageEvent?.type === "text_delta"
                  && row.assistantMessageEvent.delta === window.expected && !window.elapsed) {
                window.elapsed = at - window.started;
              }
            });
          }
        };
      });
      const editor = await openFixtureChat(page, base);
      const button = caption => page.getByRole("button", { name: caption, exact: true });
      async function measure(i) {
        const sequence = String(i).padStart(2, "0");
        const text = "Fixture response " + sequence;
        await editor.fill("Measure local reply " + sequence);
        await page.evaluate(expected => {
          window.expected = expected;
          window.elapsed = null;
        }, text);
        reply(text);
        await button("Send").click();
        await page.waitForFunction(() => window.elapsed > 0);
        await page.locator(".transcript-rows").getByText(text, { exact: true }).waitFor();
        await button("Stop").waitFor({ state: "hidden" });
        assert.equal(queue.length, 0);
        assert.equal(fixture.calls.length, i + 1);
        if (i) {
          result.ms.push(await page.evaluate(() => window.elapsed));
          result.rssMiB.push(await rss([pid, server.process().pid]));
        }
      }
      try {
        await measure(0);
        await work(measure);
        // Probe an active stream separately so ps does not compete with the timed send.
        const held = "Held local response";
        const release = reply(held, true);
        await editor.fill("Memory sample");
        await page.evaluate(value => {
          window.expected = value;
          window.elapsed = null;
        }, held);
        try {
          await button("Send").click();
          await page.waitForFunction(() => window.elapsed > 0);
          result.rssMiB.push(await rss([pid, server.process().pid]));
        } finally {
          release();
        }
        await page.locator(".transcript-rows").getByText(held, { exact: true }).waitFor();
        await button("Stop").waitFor({ state: "hidden" });
        assert.equal(fixture.calls.length, rounds + 2);
        result.rssMiB.push(await rss([pid, server.process().pid]));
        result.p95 = result.ms.slice().sort((a, b) => a - b)[Math.ceil(rounds * .95) - 1];
        result.peakMiB = Math.max(...result.rssMiB);
        result.calls = fixture.calls.length;
      } catch (error) {
        await page.screenshot({ path: join(out, name + "-failure.png") });
        throw error;
      } finally {
        await page.close();
      }
    }, log);
  } finally {
    await browser.close();
    await server.close();
    provider.close();
    provider.closeAllConnections();
    rmSync(home, { recursive: true, force: true });
  }
}

try {
  await open(before, "baseline", baseline => open(after, "candidate", async candidate => {
    for (let i = 1; i <= rounds; i++) {
      for (const measure of i % 2 ? [baseline, candidate] : [candidate, baseline]) await measure(i);
    }
  }));
  for (const [field, absolute, fraction] of [["p95", 20, .10], ["peakMiB", 32, .15]]) {
    const baseline = report.baseline[field];
    const candidate = report.candidate[field];
    const limit = baseline + Math.max(absolute, baseline * fraction);
    report[field] = { baseline, candidate, limit, passed: candidate <= limit };
    console.log(field, report[field]);
    if (!smoke) assert.ok(candidate <= limit, field);
  }
} catch (error) {
  report.failures++;
  report.error = String(error);
  throw error;
} finally {
  report.finished = new Date().toISOString();
  writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2) + "\n");
  log.end();
}

// node tests/performance/web-ready.mjs <installed baseline> <installed candidate> <report directory> [--blocked] [--smoke]
import assert from "node:assert/strict";
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { cpus, loadavg, platform, release, tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";
import { chromium } from "playwright";
import { monitorWorkspace, openFixtureChat, seedWorkspace, viewport } from "../../e2e/web-workspace.mjs";
import { withProductionCli } from "../production-cli.mjs";

const { positionals: [baseline, candidate, dir], values: { blocked, smoke } } = parseArgs({
  allowPositionals: true,
  options: { blocked: { type: "boolean", default: false }, smoke: { type: "boolean", default: false } },
});
assert.ok(baseline && candidate && dir, "Expected two installed packages and a report directory");
const targets = { baseline: realpathSync(baseline), candidate: realpathSync(candidate) };
assert.notEqual(targets.baseline, targets.candidate, "Expected distinct installed packages");
const rounds = smoke ? 1 : 10;
const report = {
  targets, blocked, smoke, rounds,
  builds: Object.fromEntries(Object.entries(targets).map(([side, target]) => [side, readFileSync(join(target, ".next/BUILD_ID"), "utf8")])),
  environment: { platform: platform(), release: release(), arch: process.arch, cores: cpus().length, load: loadavg(), node: process.version },
  S: "ms from CLI launch through isolated HOME probe, local transcript, automatic focus and two confirmed keystrokes. Chrome launched before timer.",
  Z: "gzip bytes per unique script requested by that point, summed after timing. Each response compressed independently at level 6.",
  samples: [], failures: 0,
};

// Include lazy loads already requested at the cutoff, even when still in flight.
// Recompress identically so local server compression and HTTP headers cannot skew Z.
async function scriptSizes(requests) {
  assert.ok(requests.length > 0, "No initial scripts requested");
  const scripts = [];
  for (const request of requests) {
    const response = await request.response();
    assert.ok(response?.ok(), "Failed script " + request.url());
    const body = await response.body();
    assert.ok(body.length > 0, "Empty script " + request.url());
    scripts.push({ path: new URL(request.url()).pathname, bytes: body.length, gzip: gzipSync(body, { level: 6 }).length });
  }
  return scripts;
}

async function measure(browser, log, side, round) {
  const waiting = blocked && side === "candidate";
  const sample = { side, round, errors: [], wait: {} };
  report.samples.push(sample);
  const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-ready-")));
  try {
    seedWorkspace(home);
    const page = await browser.newPage({ viewport, locale: "en-US", colorScheme: "light", reducedMotion: "reduce" });
    monitorWorkspace(page, sample.errors);
    const scripts = new Map();
    page.on("request", request => {
      if (request.resourceType() === "script") scripts.set(request.url(), request);
    });
    page.on("console", message => {
      const match = /^\[p2\] wait:(start|abort|end)$/.exec(message.text());
      if (match) sample.wait[match[1]] = performance.now() - start;
    });
    const start = performance.now();
    await withProductionCli(targets[side], home, async base => {
      try {
        sample.serverMs = performance.now() - start;
        const editor = await openFixtureChat(page, base);
        sample.readyMs = performance.now() - start;
        const initial = [...scripts.values()];
        if (waiting) {
          // If chat beat the fixture's import, prove it stays usable during activation.
          if (!sample.wait.start) await page.waitForEvent("console", m => m.text() === "[p2] wait:start");
          await page.keyboard.type("2");
          assert.equal(await editor.inputValue(), "pi2");
          sample.wait.typed = performance.now() - start;
          assert.ok(sample.wait.start <= sample.wait.typed && !sample.wait.abort && !sample.wait.end, "Expected input during the pending activation");
          if (round === 1) {
            await page.waitForEvent("console", { predicate: m => m.text() === "[p2] wait:end", timeout: 35000 });
            assert.ok(sample.wait.end - sample.wait.start >= 29900 && sample.readyMs < sample.wait.end, "Expected full 30s fixture after chat readiness");
            assert.equal(await editor.inputValue(), "pi2");
          }
        } else {
          assert.deepEqual(sample.wait, {}, "Unexpected blocking component in normal package");
        }
        sample.scripts = await scriptSizes(initial);
        sample.gzipBytes = sample.scripts.reduce((sum, script) => sum + script.gzip, 0);
        const unexpected = sample.errors.filter(error => !waiting || !/^\[p2\] (render|activation) failure$/.test(error));
        assert.deepEqual(unexpected, []);
      } finally {
        await page.close();
      }
    }, log);
    console.log(side, round, Math.round(sample.readyMs) + "ms", sample.gzipBytes + "B", sample.wait);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

function stats(side, key) {
  const values = report.samples.filter(s => s.side === side).map(s => s[key]).sort((a, b) => a - b);
  assert.equal(values.length, rounds);
  const median = (values[Math.floor((rounds - 1) / 2)] + values[Math.floor(rounds / 2)]) / 2;
  return { min: values[0], median, max: values.at(-1) };
}

function compare(key, budget) {
  const baseline = stats("baseline", key);
  const candidate = stats("candidate", key);
  const delta = candidate.median - baseline.median;
  const allowed = budget(baseline.median);
  return { baseline, candidate, delta, allowed, passed: delta <= allowed };
}

mkdirSync(dir, { recursive: true });
const log = createWriteStream(join(dir, "server.log"));
const browser = await chromium.launch({ channel: "chrome" });
try {
  report.environment.chrome = browser.version();
  for (let round = 1; round <= rounds; round++) {
    await measure(browser, log, "baseline", round);
    await measure(browser, log, "candidate", round);
  }
  report.readyMs = compare("readyMs", value => Math.max(200, value * 0.1));
  report.gzipBytes = compare("gzipBytes", value => value * 0.15);
  console.log({ readyMs: report.readyMs, gzipBytes: report.gzipBytes });
  if (!smoke && (!report.readyMs.passed || !report.gzipBytes.passed)) process.exitCode = 1;
} catch (error) {
  report.failures++;
  report.failure = String(error);
  throw error;
} finally {
  log.end();
  writeFileSync(join(dir, "summary.json"), JSON.stringify(report, null, 2) + "\n");
  await browser.close();
}

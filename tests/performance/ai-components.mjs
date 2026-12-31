// node tests/performance/ai-components.mjs <baseline> <candidate> <output> --prompt|--title
import assert from "node:assert/strict";
import { createWriteStream, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { chooseModel, connectModel, modelFixture } from "../../e2e/ai-model-fixture.mjs";
import { openFixtureChat, seedWorkspace, viewport } from "../../e2e/web-workspace.mjs";
import { withProductionCli } from "../production-cli.mjs";

const [, , baseline, candidate, output, mode] = process.argv;
assert.ok(output && ["--prompt", "--title"].includes(mode));
const prompt = mode === "--prompt";
mkdirSync(output, { recursive: true });
const log = createWriteStream(join(output, "server.log"));
const browser = await chromium.launch({ channel: "chrome" });
const report = {
  mode, baseline, candidate, chrome: browser.version(), failures: 0, samples: { baseline: [], candidate: [] },
  timing: prompt ? "click to first NDJSON event in Chrome" : "click to title displayed in selected session row",
  model: "isolated localhost OpenAI-compatible SSE fixture, no network generation",
};

async function open(target, run) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-model-timing-")));
  const fixture = { calls: [] };
  const { provider, reply, queue } = modelFixture(fixture);
  try {
    seedWorkspace(home);
    await connectModel(provider, home);
    await withProductionCli(realpathSync(target), home, async base => {
      const page = await browser.newPage({ viewport, locale: "en-US", reducedMotion: "reduce" });
      await chooseModel(page);
      const editor = await openFixtureChat(page, base);
      const action = page.getByRole("button", { name: prompt ? /^Quick rewrite ·/ : /^(Generate title|Title updated)$/ });
      await action.waitFor();
      await page.evaluate(isPrompt => {
        const fetch = window.fetch;
        document.addEventListener("click", () => { window.started = performance.now(); }, true);
        window.fetch = async (...args) => {
          const response = await fetch(...args);
          if (isPrompt && response.url.endsWith("/api/prompt-optimization")) {
            const copy = response.clone();
            const reader = copy.body.pipeThrough(new TextDecoderStream()).getReader();
            void (async () => {
              let content = "";
              for (;;) {
                const part = await reader.read();
                if (part.done) break;
                content += part.value;
                if (content.includes("\n")) {
                  const first = JSON.parse(content.split("\n")[0]);
                  if (first.type === "delta") window.elapsed = performance.now() - window.started;
                  await reader.cancel();
                  break;
                }
              }
            })();
          }
          return response;
        };
        if (!isPrompt) {
          new MutationObserver(() => {
            const name = document.querySelector('.session-tree-main[aria-current="true"] .session-tree-title')?.innerText;
            if (name === window.expected && !window.elapsed) window.elapsed = performance.now() - window.started;
          }).observe(document.body, { subtree: true, childList: true, characterData: true });
        }
      }, prompt);
      async function measure(index) {
        const text = prompt ? "请检查构建结果。" : "Build review " + index;
        if (prompt) await editor.fill("帮我检查构建");
        await page.evaluate(value => { window.expected = value; window.elapsed = null; }, text);
        reply(text);
        await action.click();
        await page.waitForFunction(() => window.elapsed > 0, null, { timeout: 10000 });
        if (prompt) await page.waitForFunction(value => document.querySelector(".chat-input-textarea").value === value, text);
        assert.equal(queue.length, 0);
        return page.evaluate(() => window.elapsed);
      }
      await measure(0);
      await run(measure);
      assert.equal(fixture.calls.length, 31);
      await page.close();
    }, log);
  } finally {
    provider.close();
    provider.closeAllConnections();
    rmSync(home, { recursive: true, force: true });
  }
}

try {
  await open(baseline, before => open(candidate, async after => {
    for (let i = 1; i <= 30; i++) {
      for (const side of i % 2 ? ["baseline", "candidate"] : ["candidate", "baseline"]) {
        report.samples[side].push(await (side === "baseline" ? before : after)(i));
      }
    }
  }));
  const p95 = values => [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1];
  const before = p95(report.samples.baseline), after = p95(report.samples.candidate);
  report.p95 = { before, after, delta: after - before, allowed: Math.max(20, before * 0.1) };
  console.log(report.p95);
  assert.ok(report.p95.delta <= report.p95.allowed);
} catch (error) {
  report.failures++;
  report.error = String(error);
  throw error;
} finally {
  await browser.close();
  log.end();
  writeFileSync(join(output, "summary.json"), JSON.stringify(report, null, 2) + "\n");
}

import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createJiti } from "jiti";

registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith(".module.css")) return nextLoad(url, context);
    return {
      format: "module",
      shortCircuit: true,
      source: "export default new Proxy({}, { get: (_, key) => String(key) });",
    };
  },
});

const jiti = createJiti(import.meta.url, {
  jsx: { runtime: "automatic" },
  tsconfigPaths: true,
});
const {
  computeCardTop,
  computeDotLayout,
  extractPlainSnippet,
  findNearestDotIndex,
  formatTurnTime,
} = await jiti.import("./turn-preview-utils.ts");
const { TurnNavRail, TurnPreviewCard } = await jiti.import("./TurnNavRail.tsx");
const { I18nProvider } = await jiti.import("@web/platform/I18nProvider");

test("centers dots vertically when they fit and compresses evenly when overflowing", () => {
  const centered = computeDotLayout(9, 600, 16, 48);
  assert.equal(centered.fillsHeight, false);
  assert.equal(centered.tops.length, 9);
  assert.equal(centered.pitch, 14);
  // 8 gaps × 14px = 112px; usable = 536px; startY = 16 + (536 - 112)/2 = 228
  assert.equal(centered.startY, 228);
  assert.equal(centered.tops[8] - centered.tops[0], 112);

  const packed = computeDotLayout(100, 300, 16, 48);
  assert.equal(packed.fillsHeight, true);
  assert.equal(packed.tops.length, 100);
  assert.equal(packed.tops[0], 16);
  assert.equal(Math.round(packed.tops[99]), 252);
});

test("findNearestDotIndex selects nearby dots and ignores empty margin space", () => {
  const layout = computeDotLayout(5, 400, 16, 48);
  assert.equal(findNearestDotIndex(layout.tops[2], layout), 2);
  assert.equal(findNearestDotIndex(layout.tops[0] - 4, layout), 0);
  assert.equal(findNearestDotIndex(layout.tops[4] + 4, layout), 4);
  assert.equal(findNearestDotIndex(10, layout), null);
  assert.equal(findNearestDotIndex(390, layout), null);
});

test("computeCardTop aligns title with dot and clamps within container bounds", () => {
  assert.equal(computeCardTop(200, 116, 600, 12), 179);
  assert.equal(computeCardTop(10, 116, 600, 12), 12);
  assert.equal(computeCardTop(590, 116, 600, 12), 472);
});

test("extractPlainSnippet strips markdown formatting and falls back for code-only replies", () => {
  const md = [
    "# Heading",
    "",
    "Found the **bug** in [shell.module.css](file:///a.css) with `line-height`.",
    "",
    "```ts",
    "const x = 1;",
    "```",
    "",
    "- Fixed spacing",
  ].join("\n");
  assert.equal(
    extractPlainSnippet(md),
    "Heading Found the bug in shell.module.css with line-height. Fixed spacing",
  );
  assert.equal(extractPlainSnippet("```sh\nnpm test\n```"), "npm test");
  assert.equal(extractPlainSnippet(""), "");
});

test("formatTurnTime handles valid timestamps and ignores invalid ones", () => {
  const ts = new Date(2026, 0, 15, 16, 36).getTime();
  assert.match(formatTurnTime(ts, "en-US"), /4:36/);
  assert.equal(formatTurnTime(undefined), "");
  assert.equal(formatTurnTime(0), "");
  assert.equal(formatTurnTime(Number.NaN), "");
});

test("TurnPreviewCard renders title, snippet, turn position, labels, and timestamp", () => {
  const ts = new Date(2026, 0, 15, 16, 36).getTime();
  const html = renderToStaticMarkup(
    React.createElement(
      I18nProvider,
      null,
      React.createElement(TurnPreviewCard, {
        index: 1,
        turn: {
          preview: () => ({ title: "First prompt title", replies: ["## Cause\nLine height was doubled."] }),
          labels: ["important"],
          timestamp: ts,
        },
        turnsBefore: 0,
        totalLoaded: 9,
        top: 100,
        onSelect() {},
      }),
    ),
  );
  assert.match(html, /data-minimap-preview-box=""/);
  assert.match(html, /data-minimap-preview-index="1"/);
  assert.match(html, /First prompt title/);
  assert.match(html, /Cause Line height was doubled\./);
  assert.match(html, /2 of 9/);
  assert.match(html, /4:36/);
  assert.match(html, /data-turn-label=""/);
  assert.match(html, /important/);
});

test("TurnPreviewCard offsets turn numbers by turnsBefore", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      I18nProvider,
      null,
      React.createElement(TurnPreviewCard, {
        index: 0,
        turn: {
          preview: () => ({ title: "Loaded turn", replies: [] }),
          labels: [],
        },
        turnsBefore: 3,
        totalLoaded: 2,
        top: 80,
        onSelect() {},
      }),
    ),
  );
  assert.match(html, /4 of 5/);
});

test("the rail highlights the reading turn without computing previews until hover", () => {
  const turn = { labels: [], preview() { assert.fail("no turn hovered"); } };
  const html = renderToStaticMarkup(React.createElement(
    I18nProvider, null,
    React.createElement(TurnNavRail, {
      turns: [turn, { ...turn, labels: ["tag"] }],
      activeIndex: 1, turnsBefore: 4, onEarlier() {}, onSelectTurn() {},
    }),
  ));
  assert.match(html, /data-minimap-earlier/);
  assert.match(html, /data-minimap-node-index="1" data-minimap-node-active="" data-minimap-node-labelled=""/);
  assert.doesNotMatch(html, /data-minimap-preview-box/);
});

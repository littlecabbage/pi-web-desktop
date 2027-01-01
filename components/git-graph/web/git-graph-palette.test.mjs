import { readStyles } from "../../../tests/fixtures/web-styles.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createJiti } from "jiti";

const { BRANCH_COLOR_COUNT } = await createJiti(import.meta.url).import("./git-graph.ts");

const graph = readFileSync(new URL("./git-graph.module.css", import.meta.url), "utf8");
const theme = readStyles(new URL("../../../apps/web/src/styles/globals.css", import.meta.url));

function luminance(hex) {
  const [r, g, b] = hex.match(/[0-9a-f]{2}/gi).map((part) => {
    const c = parseInt(part, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(fg, bg) {
  const [low, high] = [luminance(fg), luminance(bg)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

for (const mode of ["light", "dark"]) {
  test(mode + " graph lane strokes and ref text contrast with their actual surfaces", () => {
    const variables = new Map();
    for (const [, selectors, body] of theme.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!selectors.includes('[data-theme="' + mode + '"]') && !(mode === "dark" && selectors.includes("html.dark"))) continue;
      for (const [, key, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) variables.set(key, value);
    }
    function color(key) {
      const value = variables.get(key);
      const reference = /^var\(--([\w-]+)\)$/.exec(value);
      if (reference) return color(reference[1]);
      assert.match(value, /^#[0-9a-f]{6}$/i, key);
      return value;
    }
    const selector = mode === "dark" ? ":global(html.dark) .branchPalette" : ".branchPalette";
    const palette = [...graph.matchAll(/^([^\n{]+)\s*\{([^}]+)\}/gm)]
      .find(([, name]) => name.trim() === selector)?.[2];
    assert.ok(palette, selector);
    const values = [...palette.matchAll(/--git-branch-(\d+):\s*(#[0-9a-f]{6});/gi)];
    assert.deepEqual(values.map(([, index]) => Number(index)).sort((a, b) => a - b),
      Array.from({ length: BRANCH_COLOR_COUNT }, (_, i) => i));
    const lanes = values.map(([, , value]) => value);
    assert.equal(new Set(lanes).size, BRANCH_COLOR_COUNT);
    for (const surface of ["sidebar", "sidebar-hover", "sidebar-selected", "elevated"]) {
      const bg = color(surface);
      for (const lane of lanes) assert.ok(contrast(lane, bg) >= 3, lane + " on " + surface);
      for (const text of ["text", "text-muted", "text-dim"]) {
        assert.ok(contrast(color(text), bg) >= 4.5, text + " on " + surface);
      }
    }
  });
}

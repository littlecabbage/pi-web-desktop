import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { fileViewerPrismTheme } = await jiti.import("./prism-theme.ts");

test("file viewer prism themes adapt text and comments without italic CJK slanting", () => {
  const light = fileViewerPrismTheme(false);
  const dark = fileViewerPrismTheme(true);

  for (const [name, theme] of [["light", light], ["dark", dark]]) {
    assert.equal(theme['pre[class*="language-"]'].color, "var(--text)", `${name} pre ink`);
    assert.equal(theme['code[class*="language-"]'].color, "var(--text)", `${name} code ink`);
    for (const token of ["comment", "prolog", "doctype", "cdata"]) {
      assert.equal(theme[token].color, "var(--text-dim)", `${name} ${token} color`);
      assert.equal(theme[token].fontStyle, "normal", `${name} ${token} fontStyle`);
    }
    assert.equal(theme.punctuation.color, "var(--text-muted)", `${name} punctuation`);
    assert.equal(theme.operator.color, "var(--text-muted)", `${name} operator`);
  }

  // Dark theme must drop the `background` shorthand so switching themes never
  // collides with backgroundColor (#1060).
  assert.equal("background" in dark['pre[class*="language-"]'], false);

  // Light theme replaces legacy harsh primary Prism `vs` colors.
  assert.notEqual(light.keyword.color, "#0000ff");
  assert.notEqual(light.property.color, "#ff0000");
  assert.notEqual(light.comment.color, "#008000");
});

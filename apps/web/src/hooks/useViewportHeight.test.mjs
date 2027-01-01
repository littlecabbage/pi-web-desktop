import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { shouldUseVisualViewportHeight } = await jiti.import("./useViewportHeight.ts");

// Keep an independent result for every distinct keyboard or zoom condition.
for (const [name, hasFocusedEditable, viewportHeight, viewportScale, expected] of [
  ["uses the visual viewport for a focused editor when the keyboard shrinks it", true, 510, 1, true],
  ["does not keep the keyboard height after the visual viewport restores", true, 844, 1, false],
  ["restores the dynamic height as soon as the editor loses focus", false, 510, 1, false],
  ["does not mistake pinch zoom for an open keyboard", true, 422, 2, false],
  ["detects the keyboard while the page is zoomed", true, 350, 1.3, true],
  ["ignores the Safari toolbar shift while an editor is focused", true, 806, 1, false],
  ["falls back to an unscaled comparison for a missing scale", true, 510, 0, true],
]) {
  test(name, () => {
    assert.equal(shouldUseVisualViewportHeight({
      hasFocusedEditable, innerHeight: 844, viewportHeight, viewportScale,
    }), expected);
  });
}

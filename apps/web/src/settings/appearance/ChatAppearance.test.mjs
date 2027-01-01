import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { clampChatContentWidth, clampChatContentFontSize, clampUiFontSize, terminalFontSize } = await jiti.import("../../platform/useChatAppearance.ts");

test("chat width validation preserves the default and supported range", () => {
  assert.equal(clampChatContentWidth(undefined), 740);
  assert.equal(clampChatContentWidth(null), 740);
  assert.equal(clampChatContentWidth("invalid"), 740);
  assert.equal(clampChatContentWidth(500), 640);
  assert.equal(clampChatContentWidth(640), 640);
  assert.equal(clampChatContentWidth(700), 700);
  assert.equal(clampChatContentWidth(820), 820);
  assert.equal(clampChatContentWidth(1104), 1104);
  assert.equal(clampChatContentWidth(2400), 2000);
});

test("chat font size preserves the default and bounds stored or supplied values", () => {
  for (const value of [undefined, null, "invalid", Infinity, NaN]) {
    assert.equal(clampChatContentFontSize(value), 15);
  }
  assert.equal(clampChatContentFontSize(8), 12);
  assert.equal(clampChatContentFontSize("18"), 18);
  assert.equal(clampChatContentFontSize(18.7), 19);
  assert.equal(clampChatContentFontSize(30), 24);
});

test("the terminal keeps 14px at the default chat size and moves with the slider", () => {
  for (const value of [undefined, null, "invalid", 15]) assert.equal(terminalFontSize(value), 14);
  assert.equal(terminalFontSize(14), 13);
  assert.equal(terminalFontSize(12), 11);
  assert.equal(terminalFontSize(18), 17);
  assert.equal(terminalFontSize(24), 23);
  assert.equal(terminalFontSize(30), 23);
});

test("interface font size preserves the default and bounds stored or supplied values", () => {
  for (const value of [undefined, null, "invalid", Infinity, NaN]) {
    assert.equal(clampUiFontSize(value), 14);
  }
  assert.equal(clampUiFontSize(9), 12);
  assert.equal(clampUiFontSize("16"), 16);
  assert.equal(clampUiFontSize(15.6), 16);
  assert.equal(clampUiFontSize(28), 18);
});

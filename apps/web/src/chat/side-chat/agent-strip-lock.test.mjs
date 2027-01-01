import { createStorage } from "../../../../../tests/helpers/storage.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { loadAgentStripLocked, saveAgentStripLocked } = await jiti.import("./agent-strip-lock.ts");

test("the Agents strip starts unlocked, and its lock survives a reload", () => {
  const storage = createStorage();
  assert.equal(loadAgentStripLocked(storage), false);
  saveAgentStripLocked(true, storage);
  assert.equal(loadAgentStripLocked(storage), true);
});

test("the strip lock leaves the legacy minimap choice untouched", () => {
  const storage = createStorage();
  const legacyKey = "pi-web:minimap-preview-locked";
  storage.setItem(legacyKey, "true");
  assert.equal(loadAgentStripLocked(storage), false);
  saveAgentStripLocked(true, storage);
  saveAgentStripLocked(false, storage);
  assert.equal(storage.getItem(legacyKey), "true");
});

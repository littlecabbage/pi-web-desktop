import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseQueueModeUpdate } from "@pi-web-desktop/core/config/queue-modes";
import { readQueueModes, writeQueueModes } from "../src/tools/queue-settings.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { applyQueueModes, mergedQueuedMessages, queuedAgentImages } from "../src/sessions/queue.ts";

test("recall preserves SDK queue order and user images, including prompts parked during compaction", () => {
  const image = { type: "image", data: "a", mimeType: "image/png" };
  const inner = {
    getSteeringMessages: () => ["first"],
    getFollowUpMessages: () => ["second"],
    agent: {
      steeringQueue: { messages: [{ role: "user", content: [image] }] },
      followUpQueue: { messages: [{ role: "custom", content: [image] }] },
    },
  };
  const entries = [{ message: "third" }, { message: "fourth", streamingBehavior: "followUp" }];
  assert.deepEqual(mergedQueuedMessages(inner, entries), {
    steering: ["first", "third"], followUp: ["second", "fourth"],
  });
  assert.deepEqual(queuedAgentImages(inner.agent), [{ data: "a", mimeType: "image/png" }]);
});

test("a settings reload uses each live session's resolved queue modes and tolerates an unreadable file", async () => {
  const calls = [];
  const wrappers = ["closed", "broken", "live"].map(id => ({
    isAlive: () => id !== "closed",
    inner: {
      agent: { steeringMode: "one-at-a-time", followUpMode: "one-at-a-time" },
      settingsManager: {
        async reload() {
          calls.push(id);
          if (id === "broken") throw new Error("unreadable");
        },
        getSteeringMode: () => "all",
        getFollowUpMode: () => "one-at-a-time",
      },
    },
  }));
  await applyQueueModes(wrappers);
  assert.deepEqual(calls, ["broken", "live"]);
  assert.deepEqual(wrappers[1].inner.agent, wrappers[0].inner.agent);
  assert.deepEqual(wrappers[2].inner.agent, { steeringMode: "all", followUpMode: "one-at-a-time" });
});

test("queue preferences migrate the legacy setting under lock and keep unrelated settings", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "queue-preferences-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "settings.json");
  assert.ok(parseQueueModeUpdate({ steeringMode: "all", followUpMode: false }).error);
  await writeQueueModes({ steeringMode: "one-at-a-time" }, path);
  assert.equal(existsSync(path), false);
  writeFileSync(path, JSON.stringify({ queueMode: "all", unrelated: true }));
  assert.deepEqual(await readQueueModes(path), { steeringMode: "all", followUpMode: "one-at-a-time" });
  await Promise.all([
    writeQueueModes({ steeringMode: "one-at-a-time" }, path),
    writeQueueModes({ followUpMode: "all" }, path),
  ]);
  assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), { followUpMode: "all", unrelated: true });
});

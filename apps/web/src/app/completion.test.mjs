import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { claimDoneChime, DONE_CHIME_SAME_EVENT_MS } = await jiti.import("../platform/done-chime.ts");

const { workspaceVisibility } = await jiti.import("./navigation/use-workspace-view.ts");

test("a covered session remains mounted without consuming unread events", () => {
  assert.deepEqual(workspaceVisibility(true, "chat", "/project"), {
    selectedSessionId: null, mountedSessionId: "chat", showComposer: false, hidden: true,
  });
  assert.deepEqual(workspaceVisibility(false, "chat", "/project"), {
    selectedSessionId: "chat", mountedSessionId: "chat", showComposer: false, hidden: false,
  });
  assert.deepEqual(workspaceVisibility(true, null, "/project"), {
    selectedSessionId: null, mountedSessionId: null, showComposer: true, hidden: false,
  });
  assert.equal(workspaceVisibility(true, null, null).hidden, true);
});

test("the mounted chat and background poll share one completion claim in either delivery order", () => {
  for (const pollFirst of [false, true]) {
    const record = new Map();
    const storage = {
      getItem: (key) => record.get(key) ?? null,
      setItem: (key, value) => record.set(key, value),
    };
    const chimeFromChat = (now) => claimDoneChime(["hidden-chat"], now - DONE_CHIME_SAME_EVENT_MS, now, storage);
    const chimeFromPoll = (now) => claimDoneChime(["hidden-chat"], 8000, now, storage);
    const [first, second] = pollFirst ? [chimeFromPoll, chimeFromChat] : [chimeFromChat, chimeFromPoll];
    assert.equal(first(10000), true);
    assert.equal(second(10250), false);
    assert.equal(claimDoneChime(["other-session"], 8000, 10500, storage), true);
  }
});

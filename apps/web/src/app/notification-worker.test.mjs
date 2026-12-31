import assert from "node:assert/strict";
import test from "node:test";

const listeners = new Map();
globalThis.self = {
  location: {
    href: "https://pi.test/sw.js?v=test",
    origin: "https://pi.test",
  },
  addEventListener: (type, listener) => listeners.set(type, listener),
  clients: null,
};

await import("../../../../public/sw.js");

function dispatchNotificationClick(data) {
  let pending;
  let closed = false;
  listeners.get("notificationclick")({
    notification: {
      data,
      close: () => { closed = true; },
    },
    waitUntil: (promise) => { pending = promise; },
  });
  return { pending, wasClosed: () => closed };
}

test("notification click focuses and signals only the existing client at the session URL", async () => {
  const calls = [];
  const focusedClient = {
    url: "https://pi.test/?session=session-1",
    focus: async () => { calls.push("focus"); },
    postMessage: (message) => { calls.push(message); },
    navigate: async () => assert.fail("exact client should not navigate"),
  };
  self.clients = {
    matchAll: async () => [
      {
        url: "https://pi.test/?session=other",
        focus: async () => assert.fail("another client should not be focused"),
        postMessage: () => assert.fail("another client should not be signaled"),
      },
      focusedClient,
    ],
    openWindow: async () => assert.fail("existing client should be reused"),
  };

  const event = dispatchNotificationClick({ url: "/?session=session-1" });
  await event.pending;

  assert.equal(event.wasClosed(), true);
  assert.deepEqual(calls, ["focus", { type: "notification-navigation" }]);
});

test("a notification navigation message failure does not change a successful focus", async () => {
  let focused = false;
  self.clients = {
    matchAll: async () => [{
      url: "https://pi.test/?session=session-1",
      focus: async () => { focused = true; },
      postMessage: () => { throw new Error("client stopped accepting messages"); },
    }],
    openWindow: async () => assert.fail("the focus already succeeded"),
  };
  await dispatchNotificationClick({ url: "/?session=session-1" }).pending;
  assert.equal(focused, true);
});

test("notification click navigates an existing client to the session", async () => {
  const calls = [];
  const navigatedClient = {
    focus: async () => { calls.push("focus"); },
    postMessage: () => assert.fail("navigation already conveys the intent"),
  };
  const existingClient = {
    url: "https://pi.test/?session=other-session",
    navigate: async (url) => {
      calls.push(["navigate", url]);
      return navigatedClient;
    },
    focus: async () => assert.fail("the navigated client should be focused"),
  };
  self.clients = {
    matchAll: async () => [existingClient],
    openWindow: async () => assert.fail("existing client should be reused"),
  };

  const event = dispatchNotificationClick({ url: "/?session=session-1" });
  await event.pending;

  assert.deepEqual(calls, [
    ["navigate", "https://pi.test/?session=session-1"],
    "focus",
  ]);
});

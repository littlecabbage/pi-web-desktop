import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const { setupPushSubscription } = await createJiti(import.meta.url).import("./push-client.ts");

test("desktop subscriptions follow the server's application key after an upgrade", async (t) => {
  const calls = [];
  const previous = {
    options: { applicationServerKey: Uint8Array.of(1, 2, 3).buffer },
    async unsubscribe() { calls.push("unsubscribe"); return true; },
    toJSON: () => ({ endpoint: "previous" }),
  };
  let current = previous;
  const pushManager = {
    getSubscription: async () => current,
    subscribe: async ({ applicationServerKey }) => {
      calls.push("subscribe");
      assert.deepEqual([...applicationServerKey], [4, 5, 6]);
      current = {
        options: { applicationServerKey: applicationServerKey.buffer },
        toJSON: () => ({ endpoint: "desktop" }),
      };
      return current;
    },
  };
  const api = {
    window: { PushManager: {}, Notification: {} },
    Notification: { permission: "granted" },
    navigator: { serviceWorker: { ready: Promise.resolve({ pushManager }) } },
    fetch: async (url, init) => {
      if (url === "/api/push/config") return Response.json({ publicKey: "BAUG" });
      assert.equal(url, "/api/push/subscribe");
      calls.push(JSON.parse(init.body).subscription.endpoint);
      return Response.json({});
    },
  };
  for (const [name, value] of Object.entries(api)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }
  const prefs = { enabled: true, turnComplete: true, needsInput: false };
  assert.equal(await setupPushSubscription("en", prefs), true);
  assert.equal(await setupPushSubscription("zh-CN", prefs), true);
  assert.deepEqual(calls, ["unsubscribe", "subscribe", "desktop", "desktop"]);
});

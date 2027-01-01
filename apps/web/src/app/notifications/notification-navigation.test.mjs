import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { listenForNotificationNavigation } = await jiti.import("./notification-navigation.ts");

test("only the explicit worker navigation message dismisses an open view", (t) => {
  const worker = new EventTarget();
  const close = t.mock.fn();
  const remove = listenForNotificationNavigation(close, worker);

  worker.dispatchEvent(new Event("focus"));
  worker.dispatchEvent(new MessageEvent("message", { data: null }));
  worker.dispatchEvent(new MessageEvent("message", { data: { type: "other" } }));
  assert.equal(close.mock.callCount(), 0);

  worker.dispatchEvent(new MessageEvent("message", { data: { type: "notification-navigation" } }));
  assert.equal(close.mock.callCount(), 1);

  remove();
  worker.dispatchEvent(new MessageEvent("message", { data: { type: "notification-navigation" } }));
  assert.equal(close.mock.callCount(), 1);
});

test("a window notification click dismisses the view before selecting its session", async () => {
  const app = await readFile(new URL("../notifications/useSessionNotifications.ts", import.meta.url), "utf8");
  const start = app.indexOf("void showBrowserNotification({");
  const end = app.indexOf("if (Notification.permission", start);
  assert.ok(start >= 0 && end > start);
  assert.match(app.slice(start, end), /onClick: \(\) => \{\s*window\.focus\(\);\s*closeView\(\);\s*if \(targetSession\) handleSelectSession\(targetSession\)/);
});

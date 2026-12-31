import assert from "node:assert/strict";
import test from "node:test";
import { createWebPushNotifier } from "../src/events/web-push.ts";

test("push delivery honors preferences, locale and expired endpoints without an HTTP host", async () => {
  const sent = [];
  let saved;
  const push = createWebPushNotifier({
    loadState: () => null,
    generateVapidKeys: () => ({ publicKey: "public", privateKey: "private" }),
    saveState: (state) => { saved = structuredClone(state); },
    async send({ endpoint }, payload) {
      if (endpoint === "gone") throw Object.assign(new Error(), { statusCode: 410 });
      sent.push([endpoint, JSON.parse(payload)]);
    },
  }, (locale, key) => [locale, key].join("/"));
  for (const endpoint of ["gone", "quiet", "live"]) {
    push.addSubscription({ endpoint, locale: "zh", needsInput: endpoint !== "quiet" });
  }
  await push.notifySessionWaiting("a/b", undefined, "request", "  ");
  assert.deepEqual(saved.subscriptions.map(s => s.endpoint), ["quiet", "live"]);
  assert.deepEqual(sent, [["live", {
    title: "zh/attentionNeeded", body: "zh/extensionInputNeeded",
    url: "/?session=a%2Fb", tag: "pi-extension-ui:request", renotify: false,
  }]]);
});

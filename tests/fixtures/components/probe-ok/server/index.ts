import type { ServerComponent } from "@pi-web-desktop/component-sdk/server";

export default {
  call(input) {
    if (input !== "ping") throw new Error("Expected ping");
    return "pong";
  },
} satisfies ServerComponent;

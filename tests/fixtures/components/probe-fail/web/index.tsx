import type { WebComponent } from "@pi-web-desktop/component-sdk/web";

export default {
  activate({ signal }) {
    signal.addEventListener("abort", () => console.info("[p2] fail:abort"), { once: true });
    throw new Error("[p2] activation failure");
  },
} satisfies WebComponent;

import type { WebComponent } from "@pi-web-desktop/component-sdk/web";

export default {
  activate({ signal }) {
    signal.addEventListener("abort", () => console.info("[p2] render:abort"), { once: true });
    return function BrokenPanel() {
      throw new Error("[p2] render failure");
    };
  },
} satisfies WebComponent;

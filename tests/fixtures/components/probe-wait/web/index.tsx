import type { WebComponent } from "@pi-web-desktop/component-sdk/web";

export default {
  async activate({ signal }) {
    console.info("[p2] wait:start");
    signal.addEventListener("abort", () => console.info("[p2] wait:abort"), { once: true });
    // Deliberately resolve after cancellation to exercise the host's late-result guard.
    await new Promise(resolve => setTimeout(resolve, 30_000));
    console.info("[p2] wait:end");
    return function LatePanel() {
      return <button type="button">Late component</button>;
    };
  },
} satisfies WebComponent;

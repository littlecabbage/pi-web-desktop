import { useState } from "react";
import type { WebComponent } from "@pi-web-desktop/component-sdk/web";

function Probe() {
  const [clicks, setClicks] = useState(0);
  return (
    <button type="button" className="sidebar-footer-button" onClick={() => setClicks(n => n + 1)}>
      Component probe · {clicks}
    </button>
  );
}

export default {
  async activate({ signal, call }) {
    if (await call("ping") !== "pong") throw new Error("Unexpected component reply");
    window.addEventListener("p2:ping", () => window.dispatchEvent(new Event("p2:pong")), { signal });
    console.info("[p2] ok:start");
    signal.addEventListener("abort", () => console.info("[p2] ok:abort"), { once: true });
    return Probe;
  },
} satisfies WebComponent;

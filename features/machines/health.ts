// This file is also present on unmodified Pi Web hosts. Unlike the PWA icons,
// the service worker doesn't cache it. A failed load is not proof of downtime.
export const PROBE_PATH = "/icons/catppuccin/latte/_file.svg";
export const HEARTBEAT_MS = 30_000;
export const TIMEOUT_MS = 5_000;
export const SLOW_MS = 500;

export type Measurement = {
  state: "online" | "slow" | "timeout" | "unreachable" | "blocked";
  latency?: number;
  checkedAt: number;
};
export type HealthState = Measurement["state"] | "checking" | "idle";
export type Health = Record<string, Measurement | undefined>;

export function probeMachine(address: string, signal: AbortSignal): Promise<Measurement | null> {
  if (signal.aborted) return Promise.resolve(null);
  // Avoid silent mixed-content upgrades to a different URL.
  if (location.protocol === "https:" && address.startsWith("http:")) {
    return Promise.resolve({ state: "blocked", checkedAt: Date.now() });
  }

  return new Promise((resolve) => {
    const image = new Image();
    const start = performance.now();
    const timer = setTimeout(() => finish("timeout"), TIMEOUT_MS);
    const cancel = () => finish(null);
    function finish(state: Measurement["state"] | null, latency?: number) {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      image.onload = image.onerror = null;
      image.removeAttribute("src");
      resolve(state ? { state, latency, checkedAt: Date.now() } : null);
    }
    image.referrerPolicy = "no-referrer";
    image.onload = () => {
      if (image.naturalWidth !== 16 || image.naturalHeight !== 16) return finish("unreachable");
      const latency = Math.max(1, Math.round(performance.now() - start));
      if (latency >= TIMEOUT_MS) return finish("timeout");
      finish(latency >= SLOW_MS ? "slow" : "online", latency);
    };
    image.onerror = () => finish("unreachable");
    signal.addEventListener("abort", cancel, { once: true });
    image.src = address + PROBE_PATH + "?heartbeat=" + Date.now();
  });
}

// One scheduler per top-level window. Manual checks replace any older request
// for the same host. Draft origins never enter the automatic polling list.
export function watchMachines(addresses: string[], report: (address: string, result: Measurement) => void) {
  const running = new Map<string, AbortController>();
  function check(address: string, manual = false) {
    const previous = running.get(address);
    if (previous && !manual) return;
    previous?.abort();
    const controller = new AbortController();
    running.set(address, controller);
    void probeMachine(address, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      running.delete(address);
      if (result) report(address, result);
    });
  }
  function poll() {
    if (!document.hidden) {
      for (const address of addresses) check(address);
    }
  }
  function pause() {
    for (const controller of running.values()) controller.abort();
    running.clear();
  }
  function visibilityChanged() {
    if (document.hidden) pause();
    else poll();
  }

  const timer = setInterval(poll, HEARTBEAT_MS);
  document.addEventListener("visibilitychange", visibilityChanged);
  window.addEventListener("online", poll);
  poll();
  return {
    recheck(address: string) {
      if (addresses.includes(address)) check(address, true);
    },
    stop() {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener("online", poll);
      pause();
    },
  };
}

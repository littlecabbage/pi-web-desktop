import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import type {
  ComponentCall, ComponentContributions, ComponentList, ComponentSwitch, WebComponentEntry,
} from "@pi-web-desktop/component-sdk/web";

interface Slot {
  id: string;
  state: "disabled" | "loading" | "failed" | "ready" | "unavailable";
  contributions?: ComponentContributions;
  saving?: boolean;
  saveError?: boolean;
}

const empty: readonly Slot[] = [];

interface DesktopWindow extends Window {
  piDesktopTunnel?: (id: string, address?: string) => void;
}

function tunnelCapability(entry: WebComponentEntry, signal: AbortSignal) {
  if (!entry.capabilities.includes("tunnel") || typeof window === "undefined" || window !== window.top) return;
  const tunnel = (window as DesktopWindow).piDesktopTunnel;
  if (!tunnel) return;
  signal.addEventListener("abort", () => tunnel(entry.id), { once: true });
  return (address: string) => {
    if (!signal.aborted) tunnel(entry.id, address);
  };
}

async function request(signal: AbortSignal, change?: ComponentCall | ComponentSwitch) {
  const response = await fetch("/api/components", {
    signal,
    method: !change ? "GET" : "enabled" in change ? "PUT" : "POST",
    ...(change && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) }),
  });
  if (!response.ok) throw new Error("Component request failed (" + response.status + ")");
  return response.json();
}

function status(list: ComponentList, entry: WebComponentEntry) {
  const item = list?.components?.find(item => item?.id === entry.id);
  if (item?.protocol === entry.protocol && typeof item.enabled === "boolean" &&
      Array.isArray(item.capabilities) && entry.capabilities.every(cap => item.capabilities.includes(cap))) {
    return item.enabled;
  }
}

export function createComponentHost(entries: readonly WebComponentEntry[], timeoutMs = 5000) {
  const listeners = new Set<() => void>();
  const active = new Map<string, AbortController>();
  let slots = empty;
  let session: AbortController | undefined;

  function publish(next: readonly Slot[]) {
    slots = next;
    listeners.forEach(listener => listener());
  }

  function update(id: string, patch: Partial<Slot>) {
    publish(slots.map(slot => slot.id === id ? { ...slot, ...patch } : slot));
  }

  function stop(id: string) {
    active.get(id)?.abort();
    active.delete(id);
  }

  function fail(id: string) {
    stop(id);
    update(id, { state: "failed", contributions: undefined });
  }

  async function activate(entry: WebComponentEntry) {
    const { id, protocol } = entry;
    const controller = new AbortController();
    const { signal } = controller;
    active.set(id, controller);
    const timer = setTimeout(() => fail(id), timeoutMs);
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    try {
      const component = await entry.load();
      if (signal.aborted) return;
      const result = await component.activate({
        openTunnel: tunnelCapability(entry, signal),
        signal,
        async call(input) {
          if (signal.aborted || !entry.capabilities.includes("call")) throw new Error("Component call denied");
          const reply = await request(signal, { id, protocol, capability: "call", input });
          return reply.result;
        },
      });
      if (signal.aborted) return;
      const contributions = typeof result === "function" ? { Panel: result } : result;
      update(id, { state: "ready", contributions });
    } catch {
      if (!signal.aborted) fail(id);
    } finally {
      clearTimeout(timer);
    }
  }

  async function discover(signal: AbortSignal) {
    const list = await request(signal);
    if (signal.aborted) return;
    const initial = entries.map((entry): Slot => {
      const enabled = status(list, entry);
      return { id: entry.id, state: enabled === undefined ? "unavailable" : enabled ? "loading" : "disabled" };
    });
    publish(initial);
    entries.forEach((entry, index) => {
      if (initial[index].state === "loading") void activate(entry);
    });
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    snapshot: () => slots,
    serverSnapshot: () => empty,
    start() {
      if (!entries.length) return;
      const controller = new AbortController();
      session = controller;
      void discover(controller.signal).catch(() => {
        if (!controller.signal.aborted) publish(entries.map(({ id }) => ({ id, state: "unavailable" })));
      });
      return () => {
        controller.abort();
        active.forEach((_, id) => stop(id));
        session = undefined;
        publish(empty);
      };
    },
    async setEnabled(id: string, enabled: boolean) {
      const slot = slots.find(item => item.id === id);
      const entry = entries.find(item => item.id === id);
      if (!session || !entry || !slot || slot.saving || slot.state === "unavailable") return;
      const { signal } = session;
      update(id, { saving: true, saveError: false });
      try {
        const list = await request(signal, { id, protocol: entry.protocol, enabled });
        if (signal.aborted) return;
        if (status(list, entry) !== enabled) throw new Error("Unexpected component status");
        stop(id);
        update(id, { saving: false, state: enabled ? "loading" : "disabled", contributions: undefined });
        if (enabled) void activate(entry);
      } catch {
        if (!signal.aborted) update(id, { saving: false, saveError: true });
      }
    },
    fail,
  };
}

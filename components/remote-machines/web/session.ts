import { getLocalStorage } from "@pi-web-desktop/component-sdk/storage";
import { migrateMachines } from "@pi-web-desktop/component-sdk/stored-machines";
import { resumePendingMachines } from "@pi-web-desktop/component-sdk/pending-machines";
import { MACHINE_KEY, normalizeMachine, readMachines, sameMachines, storeMachines, type Machine } from "./machines";
import { watchMachines, type Health } from "./health";

const QUIET_KEY = "pi-quiet-machine-latency";

function quietPreference(storage: Storage | null) {
  try { return storage?.getItem(QUIET_KEY) !== "false"; } catch { return true; }
}

// One lifetime shared by the rail, the settings page and the latency switch.
export function createMachineSession(signal: AbortSignal) {
  const storage = getLocalStorage();
  const origin = location.origin;
  if (storage) {
    try {
      migrateMachines(storage, origin);
      resumePendingMachines(storage, origin);
    } catch { /* Storage may be read-only. The next activation retries pending imports. */ }
  }
  const listeners = new Set<() => void>();
  let state = {
    machines: readMachines(storage, origin),
    quiet: quietPreference(storage),
    results: {} as Health,
  };

  function update(patch: Partial<typeof state>) {
    if (signal.aborted) return;
    state = { ...state, ...patch };
    listeners.forEach(listener => listener());
  }

  function targets(machines: Machine[]) {
    return [origin, ...machines.map(item => item.address).sort()];
  }

  function watch(addresses: string[]) {
    return watchMachines(addresses, (address, result) => {
      update({ results: { ...state.results, [address]: result } });
    });
  }

  let watcher = watch(targets(state.machines));
  function replace(machines: Machine[]) {
    const addresses = targets(machines);
    if (addresses.join("\n") === targets(state.machines).join("\n")) {
      update({ machines });
      return;
    }
    watcher.stop();
    watcher = watch(addresses);
    update({ machines, results: Object.fromEntries(addresses.map(address => [address, state.results[address]])) });
  }

  function sync(event: StorageEvent) {
    if (!event.key || event.key === MACHINE_KEY) replace(readMachines(storage, origin));
    if (!event.key || event.key === QUIET_KEY) update({ quiet: quietPreference(storage) });
  }

  window.addEventListener("storage", sync);
  signal.addEventListener("abort", () => {
    window.removeEventListener("storage", sync);
    watcher.stop();
    listeners.clear();
  }, { once: true });

  return {
    snapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setQuiet(quiet: boolean) {
      if (signal.aborted) return;
      update({ quiet });
      try { storage?.setItem(QUIET_KEY, String(quiet)); } catch { /* Best effort. */ }
    },
    recheck(address: string) {
      if (signal.aborted) return;
      update({ results: { ...state.results, [address]: undefined } });
      watcher.recheck(address);
    },
    commit(base: Machine[], next: Machine[]): Machine[] | "failed" | "changed" {
      if (!storage || signal.aborted) return "failed";
      const current = readMachines(storage, origin);
      if (!sameMachines(base, current)) {
        replace(current);
        return "changed";
      }
      if (!storeMachines(storage, next)) return "failed";
      const saved = next.map(normalizeMachine);
      replace(saved);
      return saved;
    },
  };
}

export type MachineSession = ReturnType<typeof createMachineSession>;

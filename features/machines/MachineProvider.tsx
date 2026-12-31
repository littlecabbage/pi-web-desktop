"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getLocalStorage } from "@/lib/browser-storage";
import { migrateMachines } from "@web/storage/stored-machines";
import { MACHINE_KEY, normalizeMachine, readMachines, sameMachines, storeMachines, type Machine } from "./machines";
import { useMachineHealth } from "./useMachineHealth";

function getMachineStorage() {
  const storage = getLocalStorage();
  if (storage) {
    try { migrateMachines(storage, window.location.origin); } catch { /* Best effort, as for readMachines. */ }
  }
  return storage;
}

// An embedded Pi Web already has its parent's machine rail.
export function machineRailWidth() {
  return typeof window !== "undefined" && window.self === window.top ? 60 : 0;
}

interface MachineState extends ReturnType<typeof useMachineHealth> {
  machines: Machine[];
  commit: (base: Machine[], next: Machine[]) => Machine[] | "failed" | "changed";
}

const MachineContext = createContext<MachineState | null>(null);

export function useMachines() {
  const state = useContext(MachineContext);
  if (!state) throw new Error("MachineProvider is missing");
  return state;
}

export function MachineProvider({ children }: { children: ReactNode }) {
  const enabled = machineRailWidth() > 0;
  const [machines, setMachines] = useState(() => enabled ? readMachines(getMachineStorage(), location.origin) : []);
  const health = useMachineHealth(machines, enabled);

  useEffect(() => {
    if (!enabled) return;
    function sync(event: StorageEvent) {
      if (!event.key || event.key === MACHINE_KEY) setMachines(readMachines(getMachineStorage(), location.origin));
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [enabled]);

  function commit(base: Machine[], next: Machine[]) {
    const storage = getMachineStorage();
    if (!storage) return "failed";
    // A draft may predate a change in another tab, including a reorder.
    const current = readMachines(storage, location.origin);
    if (!sameMachines(base, current)) {
      setMachines(current);
      return "changed";
    }
    if (!storeMachines(storage, next)) return "failed";
    const saved = next.map(normalizeMachine);
    setMachines(saved);
    return saved;
  }

  return <MachineContext.Provider value={{ machines, commit, ...health }}>{children}</MachineContext.Provider>;
}

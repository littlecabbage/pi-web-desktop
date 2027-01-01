import {
  cleanMachines, MACHINE_KEY, machineOrigin, MAX_MACHINE_LIST_LENGTH, MAX_MACHINES, migrateMachines, type Machine,
} from "./stored-machines.ts";
import { STORAGE_PREFIX } from "@pi-web-desktop/component-sdk/storage-migration";

/** Compare normalized origins, but never rebuild the saved list from a filtered or truncated read. */
export function addMachines(storage: Storage, origin: string, machines: Machine[], pending: Set<number>): number {
  for (const index of pending) if (machines[index].address === origin) pending.delete(index);
  if (!pending.size) return 0;
  const current = migrateMachines(storage, origin);
  const raw = current ?? "[]";
  if (raw.length > MAX_MACHINE_LIST_LENGTH) return 0;
  const saved: unknown = JSON.parse(raw);
  if (!Array.isArray(saved)) throw new Error("Invalid saved machine list");
  const addresses = new Set(saved.map((item) => typeof item?.address === "string" ? machineOrigin(item.address) : null));
  const additions: number[] = [];
  let length = JSON.stringify(saved).length;
  for (const index of pending) {
    const machine = machines[index];
    if (addresses.has(machine.address)) {
      pending.delete(index);
      continue;
    }
    const size = JSON.stringify(machine).length + (saved.length ? 1 : 0);
    if (saved.length >= MAX_MACHINES || length + size > MAX_MACHINE_LIST_LENGTH) continue;
    saved.push(machine);
    length += size;
    additions.push(index);
  }
  if (additions.length) {
    if (storage.getItem(MACHINE_KEY) !== current) throw new Error("Saved machines changed during import");
    storage.setItem(MACHINE_KEY, JSON.stringify(saved));
    for (const index of additions) pending.delete(index);
  }
  return additions.length;
}

// Only a disabled component needs a copy of its outstanding, sanitized records.
// The receipt key identifies the original file. Never replay drafts, titles or home state.
export function resumePendingMachines(storage: Storage, origin: string) {
  const prefix = STORAGE_PREFIX + "imported:";
  let added = 0;
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix) || !/^[a-f0-9]{32}$/.test(key.slice(prefix.length))) continue;
    try {
      const raw = storage.getItem(key);
      if (!raw || raw === "1") continue;
      const receipt = JSON.parse(raw);
      if (!Array.isArray(receipt?.deferred) || !Array.isArray(receipt.machines) || !Array.isArray(receipt.drafts)) continue;
      const machines = cleanMachines(JSON.stringify(receipt.deferred), "");
      if (machines.length !== receipt.deferred.length || machines.length !== receipt.machines.length) continue;
      const pending = new Set(machines.keys());
      added += addMachines(storage, origin, machines, pending);
      if (storage.getItem(key) !== raw) continue;
      receipt.machines = [...pending].map(index => receipt.machines[index]);
      receipt.deferred = pending.size ? [...pending].map(index => machines[index]) : undefined;
      const incomplete = pending.size || receipt.drafts.length || receipt.home || receipt.title;
      storage.setItem(key, incomplete ? JSON.stringify(receipt) : "1");
    } catch { /* Keep this file pending and continue with other valid receipts. */ }
  }
  return added;
}

import {
  MACHINE_KEY, machineOrigin, MAX_MACHINE_LIST_LENGTH, MAX_MACHINES, migrateMachines, type Machine,
} from "@web/storage/stored-machines";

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

import { getLocalStorage } from "../../lib/browser-storage";
import { machineOrigin, readMachines, type Machine } from "../machines/machines";
import { parseTitleModel } from "../session-title-model/model";
import { MACHINE_KEY, readOnce, TITLE_KEY } from "./storage";

export const MAX_MACHINES = 100;
const MAX_MACHINE_LIST_LENGTH = 256 * 1024;

export function cleanMachines(raw: string, origin: string) {
  if (raw.length > MAX_MACHINE_LIST_LENGTH) return [];
  return readMachines({ getItem: () => raw }, origin).slice(0, MAX_MACHINES);
}

export function cleanTitle(raw: string) {
  const choice = raw.length <= 2048 && parseTitleModel(raw);
  if (!choice || choice.provider.length > 256 || choice.id.length > 512
    || /[\p{Cc}]/u.test(choice.provider + choice.id)) return null;
  return choice;
}

export function readTitleChoice(storage: Storage) {
  return readOnce(storage, TITLE_KEY, (raw) => {
    const choice = cleanTitle(raw);
    return choice ? JSON.stringify(choice) : null;
  });
}

export function migrateMachines(storage: Storage, origin: string) {
  return readOnce(storage, MACHINE_KEY, (raw) => {
    const machines = cleanMachines(raw, origin);
    return machines.length ? JSON.stringify(machines) : null;
  });
}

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

export function getMachineStorage() {
  const storage = getLocalStorage();
  if (storage) {
    try { migrateMachines(storage, window.location.origin); } catch { /* Best effort, as for readMachines. */ }
  }
  return storage;
}

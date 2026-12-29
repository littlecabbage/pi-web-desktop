import { getLocalStorage } from "../../lib/browser-storage";
import { readMachines } from "../machines/machines";
import { parseTitleModel } from "../session-title-model/model";
import { MACHINE_KEY, readOnce, TITLE_KEY } from "./storage";

export const MAX_MACHINES = 100;

export function cleanMachines(raw: string, origin: string) {
  if (raw.length > 256 * 1024) return [];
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

export function getMachineStorage() {
  const storage = getLocalStorage();
  if (storage) {
    try { migrateMachines(storage, window.location.origin); } catch { /* Best effort, as for readMachines. */ }
  }
  return storage;
}

import { validAlias } from "./machine-label";

export const MACHINE_KEY = "pi-web:machines:v1";
export const icons = ["server", "desktop", "cloud", "laptop"] as const;

export interface Machine {
  name: string;
  address: string;
  icon: typeof icons[number];
  mode: "embed" | "tab";
  alias?: string;
}

export const blankMachine: Machine = { name: "", address: "", icon: "server", mode: "embed" };

// Store origins only. In particular, a login URL, credentials and query tokens
// must never be persisted or used as the source of a frame.
export function machineOrigin(input: string): string | null {
  const value = input.trim();
  if (!/^https?:\/\/[^\s/?#@\\]+\/?$/i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.origin;
  } catch {
    return null;
  }
}

// Alias problems are reported by machine-label.ts; old records with a bad alias
// stay readable instead of losing the machine.
export function machineError(draft: Machine, others: readonly Machine[], local: string) {
  const name = draft.name.trim();
  if (!name || name.length > 40) return "missingName";
  const address = machineOrigin(draft.address);
  if (!address) return "invalid";
  if (address === local || others.some((machine) => machine.address === address)) return "duplicate";
  return null;
}

export function normalizeMachine(draft: Machine): Machine {
  const name = draft.name.trim();
  const address = machineOrigin(draft.address);
  if (!address) throw new TypeError("Invalid Pi Web origin");
  const alias = typeof draft.alias === "string" ? draft.alias.trim() : undefined;
  const machine: Machine = { name, address, icon: draft.icon, mode: draft.mode };
  if (validAlias(alias)) machine.alias = alias;
  return machine;
}

export function machineDirty(draft: Machine, original: Machine): boolean {
  return draft.name !== original.name
    || draft.address !== original.address
    || draft.icon !== original.icon
    || draft.mode !== original.mode
    || (draft.alias ?? "") !== (original.alias ?? "");
}

export function readMachines(storage: Pick<Storage, "getItem"> | null, local: string): Machine[] {
  try {
    const data: unknown = JSON.parse(storage?.getItem(MACHINE_KEY) ?? "[]");
    if (!Array.isArray(data)) return [];
    const result: Machine[] = [];
    for (const item of data) {
      if (!item || typeof item.name !== "string" || typeof item.address !== "string"
        || !icons.includes(item.icon) || (item.mode !== "tab" && item.mode !== "embed")
        || machineError(item, result, local)) continue;
      result.push(normalizeMachine(item));
    }
    return result;
  } catch {
    return [];
  }
}

export function storeMachines(storage: Pick<Storage, "setItem"> | null, next: Machine[]): boolean {
  if (!storage) return false;
  try {
    storage.setItem(MACHINE_KEY, JSON.stringify(next.map(normalizeMachine)));
    return true;
  } catch {
    return false;
  }
}

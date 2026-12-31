import { validAlias } from "./machine-label";
import { MACHINE_KEY } from "../migration/storage";

export { MACHINE_KEY };
export const icons = ["server", "desktop", "cloud", "laptop"] as const;

export interface Machine {
  name: string;
  address: string;
  icon: typeof icons[number];
  mode: "embed" | "desktopWindow" | "tab";
  alias?: string;
}

export const blankMachine: Machine = { name: "", address: "", icon: "server", mode: "embed" };

// Store origins only. In particular, a login URL, credentials and query tokens
// must never be persisted or used as the source of a frame.
export function machineOrigin(input: string): string | null {
  const match = /^(https?:\/\/)?(?:\[[\da-f:.]+\]|[^:\s/?#@\\]+)(?::\d+)?\/?$/i.exec(input.trim());
  if (!match) return null;
  try {
    const [address, scheme] = match;
    const url = new URL(scheme ? address : "http://" + address);
    // URL accepts punctuation and empty DNS labels. Catch those locally
    // instead of reporting a connection failure for a malformed host.
    const host = url.hostname.replace(/\.$/, "");
    if (!host.startsWith("[") && !/^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*$/i.test(host)) return null;
    if (url.port === "0") return null;
    return url.origin;
  } catch {
    return null;
  }
}

// Only the native app's local main frame can open a tunnel window.
// Browser sessions and non-loopback machines retain their iframe behavior.
type DesktopShell = Pick<Window, "location"> & { openPiTunnel?: (address: string) => void };
export function desktopTunnel(address: string | null, shell: DesktopShell = window) {
  if (!shell.openPiTunnel || !address || address === shell.location.origin || machineOrigin(address) !== address) return;
  const { hostname } = new URL(address);
  if (hostname === "localhost" || hostname === "[::1]" || /^127(?:\.\d+){3}$/.test(hostname)) return shell.openPiTunnel;
}

// A desktop preference imported in a browser still opens in the current view.
export function machineOpening(machine: Machine, shell: DesktopShell = window) {
  const address = machineOrigin(machine.address);
  const tunnel = desktopTunnel(address, shell);
  const mode = machine.mode === "desktopWindow" && !tunnel ? "embed" : machine.mode;
  return { mode, openWindow: tunnel && address ? () => tunnel(address) : undefined };
}

// Only suggest a clean origin. Never repeat a pasted login, token or path
// in the hint, or send a request until the corrected value is tested.
export function suggestedOrigin(input: string): string | null {
  const parts = /^(https?:\/\/)?([^/?#@\\\s]+)\/[^?#\\]+$/i.exec(input.trim());
  return parts ? machineOrigin((parts[1] ?? "") + parts[2]) : null;
}

export function moveMachine(machines: Machine[], from: number, to: number) {
  if (from === to || !machines[from] || !machines[to]) return machines;
  const next = machines.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export function sameMachines(left: Machine[], right: Machine[]) {
  return left.length === right.length && left.every((item, index) => !machineDirty(item, right[index]));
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
        || !icons.includes(item.icon) || (item.mode !== "tab" && item.mode !== "embed" && item.mode !== "desktopWindow")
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

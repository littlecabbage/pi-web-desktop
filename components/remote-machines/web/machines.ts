import { MACHINE_KEY, machineOrigin, normalizeMachine, parseMachines, type Machine } from "@pi-web-desktop/component-sdk/stored-machines";

export { icons, MACHINE_KEY, machineError, machineOrigin, normalizeMachine, type Machine } from "@pi-web-desktop/component-sdk/stored-machines";

export const blankMachine: Machine = { name: "", address: "", icon: "server", mode: "embed" };

// Only the native app's local main frame can open a tunnel window.
// Browser sessions and non-loopback machines retain their iframe behavior.
type DesktopShell = Pick<Window, "location"> & { openPiTunnel?: (address: string) => void };
export function desktopTunnel(address: string | null, shell: DesktopShell) {
  if (!shell.openPiTunnel || !address || address === shell.location.origin || machineOrigin(address) !== address) return;
  const { hostname } = new URL(address);
  if (hostname === "localhost" || hostname === "[::1]" || /^127(?:\.\d+){3}$/.test(hostname)) return shell.openPiTunnel;
}

// A desktop preference imported in a browser still opens in the current view.
export function machineOpening(machine: Machine, shell: DesktopShell) {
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

export function machineDirty(draft: Machine, original: Machine): boolean {
  return draft.name !== original.name
    || draft.address !== original.address
    || draft.icon !== original.icon
    || draft.mode !== original.mode
    || (draft.alias ?? "") !== (original.alias ?? "");
}

export function readMachines(storage: Pick<Storage, "getItem"> | null, local: string): Machine[] {
  try {
    return parseMachines(storage?.getItem(MACHINE_KEY) ?? "[]", local);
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

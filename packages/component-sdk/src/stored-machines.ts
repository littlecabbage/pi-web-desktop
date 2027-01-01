import { terminalWidth } from "@pi-web-desktop/session-content/ansi";
import { readOnce, STORAGE_PREFIX } from "@pi-web-desktop/component-sdk/storage-migration";

export const MACHINE_KEY = STORAGE_PREFIX + "machines:v1";
export const MAX_MACHINES = 100;
export const MAX_MACHINE_LIST_LENGTH = 256 * 1024;
export const icons = ["server", "desktop", "cloud", "laptop"] as const;

export interface Machine {
  name: string;
  address: string;
  icon: typeof icons[number];
  mode: "embed" | "desktopWindow" | "tab";
  alias?: string;
}

const CONTROL_RE = /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u;

/** A hand-filled alias fits the sidebar: non-empty, no control characters, at most 6 cells. */
export function validAlias(value: string | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (CONTROL_RE.test(trimmed)) return false;
  const width = terminalWidth(trimmed);
  return width > 0 && width <= 6;
}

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

export function parseMachines(raw: string, local: string): Machine[] {
  try {
    const data: unknown = JSON.parse(raw);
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

export function cleanMachines(raw: string, origin: string) {
  if (raw.length > MAX_MACHINE_LIST_LENGTH) return [];
  return parseMachines(raw, origin).slice(0, MAX_MACHINES);
}

export function migrateMachines(storage: Storage, origin: string) {
  return readOnce(storage, MACHINE_KEY, (raw) => {
    const machines = cleanMachines(raw, origin);
    return machines.length ? JSON.stringify(machines) : null;
  });
}

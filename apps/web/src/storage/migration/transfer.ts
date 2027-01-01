import { isRecord } from "@pi-web-desktop/contracts/is-record";
import { cleanModelChoice } from "@pi-web-desktop/contracts/model-choice";
import { cleanMachines, MAX_MACHINES, migrateMachines } from "@pi-web-desktop/component-sdk/stored-machines";
import { readTitleChoice, TITLE_KEY } from "@pi-web-desktop/component-sdk/title-choice";
import { addMachines } from "@pi-web-desktop/component-sdk/pending-machines";
import { NIGHTLY_BROWSER_FORMAT, NIGHTLY_STORAGE_PREFIX } from "./legacy";
import {
  addDrafts, collectDrafts, HOME_KEY, MAX_STORED_DRAFTS, migrateDrafts,
  parseDraft, readHome, STORAGE_PREFIX, type StoredDraft,
} from "./storage";

const FORMAT = "pi-web-desktop/browser";
export const MAX_TRANSFER_BYTES = 4 * 1024 * 1024;

export interface BrowserData {
  local: Storage;
  tab: Storage | null;
  origin: string;
  pathname: string;
}

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error("Invalid Pi Web Desktop browser data");
}

function fields(value: unknown, allowed: string[]): value is Record<string, unknown> {
  return isRecord(value) && Object.keys(value).every((key) => allowed.includes(key));
}

function checkSize(text: string) {
  check(text.length <= MAX_TRANSFER_BYTES && new TextEncoder().encode(text).length <= MAX_TRANSFER_BYTES);
}

/** No storage dump, session files, login state, URLs with paths, images or arbitrary preferences. */
export function exportMigration({ local, tab, origin, pathname }: BrowserData): string {
  migrateDrafts(local);
  const machines = cleanMachines(migrateMachines(local, origin) ?? "[]", origin);
  const title = cleanModelChoice(readTitleChoice(local) ?? "");
  // getRandomValues also works on HTTP LAN origins where randomUUID is unavailable.
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const text = JSON.stringify({
    format: FORMAT, version: 1, id, drafts: collectDrafts(local), machines, title,
    home: tab !== null && readHome(tab, pathname),
  });
  checkSize(text);
  return text;
}

/** Validate the complete file before the first storage access, including the nested allow-list. */
function parseFile(text: string) {
  checkSize(text);
  const file: unknown = JSON.parse(text);
  check(fields(file, ["format", "version", "id", "drafts", "machines", "title", "home"]));
  check((file.format === FORMAT || file.format === NIGHTLY_BROWSER_FORMAT) && file.version === 1 && typeof file.home === "boolean");
  check(typeof file.id === "string" && /^[a-f0-9]{32}$/.test(file.id));
  check(Array.isArray(file.drafts) && file.drafts.length <= MAX_STORED_DRAFTS);
  const drafts: StoredDraft[] = [];
  const keys = new Set<string>();
  for (const item of file.drafts) {
    check(fields(item, ["key", "text", "at"]) && typeof item.key === "string" && !keys.has(item.key));
    const draft = parseDraft(item.key, item);
    check(draft);
    keys.add(item.key);
    drafts.push(draft);
  }
  check(Array.isArray(file.machines) && file.machines.length <= MAX_MACHINES);
  for (const machine of file.machines) {
    check(fields(machine, ["name", "address", "icon", "mode", "alias"]));
  }
  // parseMachines rejects credentials, paths, query tokens, duplicates and unknown modes.
  const machines = cleanMachines(JSON.stringify(file.machines), "");
  check(machines.length === file.machines.length);
  for (const [index, machine] of machines.entries()) {
    const original = file.machines[index];
    check(original.address === machine.address && original.name === machine.name && original.alias === machine.alias);
  }
  check(file.title === null || fields(file.title, ["id", "provider"]));
  const title = cleanModelChoice(JSON.stringify(file.title));
  check(file.title === null || title !== null);
  return { id: file.id, home: file.home, machines, title, drafts };
}

export interface ImportResult {
  added: number;
  skippedDrafts: number;
  skippedMachines: number;
  deferredMachines?: number;
}

// Track the positions still eligible for retry. Never retain draft text or paths.
function pendingItems(raw: string | null, data: ReturnType<typeof parseFile>) {
  if (raw === null) return {
    drafts: new Set(data.drafts.keys()), machines: new Set(data.machines.keys()), title: !!data.title, home: data.home,
  };
  const saved: unknown = JSON.parse(raw);
  check(isRecord(saved));
  function indices(value: unknown, length: number) {
    check(Array.isArray(value) && value.length <= length && value.every((i) => Number.isInteger(i) && i >= 0 && i < length));
    return new Set<number>(value);
  }
  return {
    drafts: indices(saved.drafts, data.drafts.length), machines: indices(saved.machines, data.machines.length),
    title: saved.title === true, home: saved.home === true,
  };
}

/** Only capacity skips and unfinished writes remain eligible on the next import of this file. */
export function importMigration(text: string, { local, tab, pathname, origin }: BrowserData, machinesEnabled = true): ImportResult {
  const data = parseFile(text);
  const suffix = `imported:${data.id}`;
  const receipt = STORAGE_PREFIX + suffix;
  let raw = local.getItem(receipt);
  const previous = raw ?? local.getItem(NIGHTLY_STORAGE_PREFIX + suffix);
  if (previous === "1") return { added: 0, skippedDrafts: 0, skippedMachines: 0 };
  const pending = pendingItems(previous, data);
  const { drafts, machines } = pending;
  const defer = !machinesEnabled && machines.size > 0;
  function checkpoint() {
    const { title, home } = pending;
    const next = drafts.size || machines.size || title || home ? JSON.stringify({
      deferred: defer ? [...machines].map(index => data.machines[index]) : undefined,
      drafts: [...drafts], machines: [...machines], title: title || undefined, home: home || undefined,
    }) : "1";
    if (next !== raw) local.setItem(receipt, next);
    raw = next;
  }

  migrateDrafts(local);
  let added = 0;
  try {
    added += addDrafts(local, data.drafts, drafts, checkpoint);
    if (machinesEnabled) added += addMachines(local, origin, data.machines, machines);
    if (pending.title && data.title && readTitleChoice(local) === null) {
      local.setItem(TITLE_KEY, JSON.stringify(data.title));
      added++;
    }
    pending.title = false;
    if (pending.home && data.home && tab && !readHome(tab, pathname) && tab.getItem(HOME_KEY) === null) {
      tab.setItem(HOME_KEY, pathname);
      added++;
    }
    pending.home = false;
  } finally {
    checkpoint();
  }
  if (defer) return { added, skippedDrafts: drafts.size, skippedMachines: 0, deferredMachines: machines.size };
  return { added, skippedDrafts: drafts.size, skippedMachines: machines.size };
}

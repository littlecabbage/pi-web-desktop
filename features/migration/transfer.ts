import { isRecord } from "../../lib/is-record";
import { cleanMachines, cleanTitle, MAX_MACHINES, migrateMachines, readTitleChoice } from "./choices";
import {
  addDrafts, collectDrafts, HOME_KEY, MACHINE_KEY, MAX_STORED_DRAFTS, migrateDrafts,
  parseDraft, readHome, TITLE_KEY, type StoredDraft,
} from "./storage";

const FORMAT = "pi-wb-desktop/browser";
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
  const title = cleanTitle(readTitleChoice(local) ?? "");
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
  check(file.format === FORMAT && file.version === 1 && typeof file.home === "boolean");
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
  // readMachines rejects credentials, paths, query tokens, duplicates and unknown modes.
  const machines = cleanMachines(JSON.stringify(file.machines), "");
  check(machines.length === file.machines.length);
  for (const [index, machine] of machines.entries()) {
    const original = file.machines[index];
    check(original.address === machine.address && original.name === machine.name && original.alias === machine.alias);
  }
  check(file.title === null || fields(file.title, ["id", "provider"]));
  const title = cleanTitle(JSON.stringify(file.title));
  check(file.title === null || title !== null);
  return { id: file.id, home: file.home, machines, title, drafts };
}

/** Import fills holes only. The receipt also prevents replay after a draft was sent or cleared. */
export function importMigration(text: string, { local, tab, pathname, origin }: BrowserData): number {
  const data = parseFile(text);
  const receipt = `pi-wb:imported:${data.id}`;
  if (local.getItem(receipt) !== null) return 0;
  migrateDrafts(local);
  let added = addDrafts(local, data.drafts);
  const machines = data.machines.filter((item) => item.address !== origin);
  if (machines.length && migrateMachines(local, origin) === null) {
    local.setItem(MACHINE_KEY, JSON.stringify(machines));
    added++;
  }
  if (data.title && readTitleChoice(local) === null) {
    local.setItem(TITLE_KEY, JSON.stringify(data.title));
    added++;
  }
  if (data.home && tab && tab.getItem(HOME_KEY) === null && !readHome(tab, pathname)) {
    tab.setItem(HOME_KEY, pathname);
    added++;
  }
  local.setItem(receipt, "1");
  return added;
}

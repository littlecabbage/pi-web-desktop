import { isRecord } from "../../lib/is-record";
import { SESSION_ID_PATTERN } from "../../lib/session-ui-state-shared";

export const DRAFT_PREFIX = "pi-wb:draft:";
export const MAX_STORED_DRAFTS = 50;
export const MAX_STORED_DRAFT_LENGTH = 20_000;
export const MACHINE_KEY = "pi-wb:machines:v1";
export const TITLE_KEY = "pi-wb:session-title-model";
export const HOME_KEY = "pi-wb:home";
const DRAFT_MARK = "pi-wb:migrated:drafts:v1";

export function readOnce(storage: Storage, key: string, clean: (value: string) => string | null): string | null {
  const current = storage.getItem(key);
  if (current !== null) return current;
  const marker = `pi-wb:migrated:${key.slice("pi-wb:".length)}`;
  if (storage.getItem(marker) !== null) return current;
  const old = storage.getItem(`pi-web:${key.slice("pi-wb:".length)}`);
  const value = old === null ? null : clean(old);
  // A refused write must be retryable. A value written by another tab wins.
  if (value !== null && storage.getItem(key) === null) storage.setItem(key, value);
  storage.setItem(marker, "1");
  return storage.getItem(key) ?? value;
}

export function readHome(storage: Storage, path: string) {
  return readOnce(storage, HOME_KEY, (value) => value === path ? path : null) === path;
}

export interface StoredDraft { key: string; text: string; at: number }

export function parseDraft(key: string, value: unknown): StoredDraft | null {
  if (!isRecord(value) || typeof value.text !== "string" || !value.text || value.text.length > MAX_STORED_DRAFT_LENGTH
    || typeof value.at !== "number" || !Number.isSafeInteger(value.at) || value.at < 0) return null;
  if (key.startsWith("parked-new:")) {
    const cwd = key.slice("parked-new:".length);
    if (!cwd || cwd.length > 4096 || /[\p{Cc}]/u.test(cwd)) return null;
  } else if (key.length > 256 || !SESSION_ID_PATTERN.test(key)) return null;
  return { key, text: value.text, at: value.at };
}

function draftKeys(storage: Storage, prefix: string) {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  return keys;
}

export function collectDrafts(storage: Storage, prefix = DRAFT_PREFIX): StoredDraft[] {
  const entries: StoredDraft[] = [];
  for (const key of draftKeys(storage, prefix)) {
    const raw = storage.getItem(key);
    if (!raw || raw.length > MAX_STORED_DRAFT_LENGTH * 6 + 128) continue;
    try {
      const draft = parseDraft(key.slice(prefix.length), JSON.parse(raw));
      if (draft) entries.push(draft);
    } catch { /* One damaged draft does not block its neighbours. */ }
  }
  return entries.sort((a, b) => b.at - a.at).slice(0, MAX_STORED_DRAFTS);
}

export function addDrafts(storage: Storage, drafts: StoredDraft[], pending = new Set(drafts.keys())): number {
  if (!pending.size) return 0;
  let free = MAX_STORED_DRAFTS - draftKeys(storage, DRAFT_PREFIX).length;
  let added = 0;
  for (const index of pending) {
    const { key, text, at } = drafts[index];
    // Even when full, retire conflicts so clearing a local draft cannot revive the imported one.
    if (storage.getItem(DRAFT_PREFIX + key) === null) {
      if (free <= 0) continue;
      storage.setItem(DRAFT_PREFIX + key, JSON.stringify({ text, at }));
      free--;
      added++;
    }
    pending.delete(index);
  }
  return added;
}

export function migrateDrafts(storage: Storage) {
  if (storage.getItem(DRAFT_MARK) !== null) return;
  const drafts = collectDrafts(storage, "pi-web:draft:");
  addDrafts(storage, drafts);
  storage.setItem(DRAFT_MARK, "1");
}

// The original sidebar and workspace helpers still pass their logical names.
// Only simple, enumerated preferences may be copied from the old namespace.
const preferences = new Map([
  ["pi-web:sidebar-tab", ["sessions", "files"]],
  ["pi-web:sidebar-list-mode", ["projects", "recent"]],
  ["pi-web:sidebar-pins-collapsed", ["true", "false"]],
  ["pi-web:sidebar-files-collapsed", ["true", "false"]],
  ["pi-web:sidebar-files-show-ignored", ["true", "false"]],
  ["pi-web:sidebar-changes-view-mode", ["list", "tree"]],
]);

export function scopedStorage(storage: Storage) {
  const physical = (key: string) => key.replace(/^pi-web:/, "pi-wb:");
  return {
    getItem(key: string) {
      const allowed = preferences.get(key);
      if (!allowed) return storage.getItem(physical(key));
      return readOnce(storage, physical(key), (value) => allowed.includes(value) ? value : null);
    },
    setItem: (key: string, value: string) => storage.setItem(physical(key), value),
    removeItem: (key: string) => storage.removeItem(physical(key)),
  };
}

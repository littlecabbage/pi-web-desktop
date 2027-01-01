import { isRecord } from "@pi-web-desktop/contracts/is-record";
import { SESSION_ID_PATTERN } from "@pi-web-desktop/contracts/session-ui-state";
import { canReadUpstream, NIGHTLY_STORAGE_PREFIX, STORAGE_PREFIX, UPSTREAM_PREFIX } from "@pi-web-desktop/component-sdk/storage-migration";

export { STORAGE_PREFIX };
export { scopedStorage } from "@pi-web-desktop/component-sdk/storage";
export const DRAFT_PREFIX = STORAGE_PREFIX + "draft:";
export const MAX_STORED_DRAFTS = 50;
export const MAX_STORED_DRAFT_LENGTH = 20_000;
export { HOME_KEY, readHome } from "@pi-web-desktop/component-sdk/home-state";
const DRAFT_MARK = STORAGE_PREFIX + "migrated:drafts:v1";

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

function readDraft(storage: Storage, prefix: string, key: string) {
  const raw = storage.getItem(prefix + key);
  if (!raw || raw.length > MAX_STORED_DRAFT_LENGTH * 6 + 128) return null;
  try {
    return parseDraft(key, JSON.parse(raw));
  } catch { return null; }
}

export function collectDrafts(storage: Storage, prefix = DRAFT_PREFIX): StoredDraft[] {
  const entries: StoredDraft[] = [];
  for (const key of draftKeys(storage, prefix)) {
    const draft = readDraft(storage, prefix, key.slice(prefix.length));
    if (draft) entries.push(draft);
  }
  return entries.sort((a, b) => b.at - a.at).slice(0, MAX_STORED_DRAFTS);
}

const draftSources = { nightly: NIGHTLY_STORAGE_PREFIX + "draft:", upstream: UPSTREAM_PREFIX + "draft:" };
interface LegacyDraft { key: string; source: keyof typeof draftSources }

export function addDrafts(
  storage: Storage, drafts: (StoredDraft | LegacyDraft)[], pending: Set<number>, checkpoint: () => void,
): number {
  const current = new Set(draftKeys(storage, DRAFT_PREFIX));
  // Retire *all* conflicts before the first write, even when full or if a later write fails.
  for (const index of pending) {
    if (current.has(DRAFT_PREFIX + drafts[index].key)) pending.delete(index);
  }
  // Reserve the largest receipt first. Subsequent checkpoints only shrink it.
  checkpoint();
  let added = 0;
  for (const index of pending) {
    if (current.size >= MAX_STORED_DRAFTS) break;
    const item = drafts[index];
    const key = DRAFT_PREFIX + item.key;
    const draft = "source" in item ? readDraft(storage, draftSources[item.source], item.key) : item;
    let written: string | undefined;
    if (draft) {
      if (storage.getItem(key) === null) {
        written = JSON.stringify({ text: draft.text, at: draft.at });
        storage.setItem(key, written);
        added++;
      }
      current.add(key);
    }
    pending.delete(index);
    try {
      checkpoint();
    } catch (error) {
      // Do not expose an unreceipted draft that a retry could bring back after
      // send. Roll back only our own copy, never a subsequent edit or the source.
      pending.add(index);
      if (written !== undefined && storage.getItem(key) === written) storage.removeItem(key);
      throw error;
    }
  }
  return added;
}

// Unlike a fixed JSON export, the old storage can be reordered or edited. Freeze
// identities, not positions or draft text, and never re-scan it for new work.
function legacyDrafts(storage: Storage): LegacyDraft[] {
  const drafts = new Map<string, LegacyDraft>();
  for (const source of ["nightly", "upstream"] as const) {
    if (source === "upstream" && !canReadUpstream(storage, "drafts:v1")) continue;
    for (const { key } of collectDrafts(storage, draftSources[source])) {
      if (!drafts.has(key)) drafts.set(key, { key, source });
    }
  }
  return [...drafts.values()];
}

function pendingDrafts(raw: string): LegacyDraft[] {
  const saved: unknown = JSON.parse(raw);
  if (!Array.isArray(saved) || saved.length > 2 * MAX_STORED_DRAFTS
    || !saved.every((item) => isRecord(item) && typeof item.key === "string"
      && (item.source === "nightly" || item.source === "upstream"))) throw new Error("Invalid draft migration receipt");
  return saved;
}

export function isDraftPending(storage: Storage, key: string) {
  const raw = storage.getItem(DRAFT_MARK);
  return raw === null || (raw !== "1" && pendingDrafts(raw).some((item) => item.key === key));
}

export function migrateDrafts(storage: Storage, discardedKey?: string) {
  let raw = storage.getItem(DRAFT_MARK);
  if (raw === "1") return;
  const drafts = (raw === null ? legacyDrafts(storage) : pendingDrafts(raw)).filter((item) => item.key !== discardedKey);
  const pending = new Set(drafts.keys());
  addDrafts(storage, drafts, pending, () => {
    const next = pending.size ? JSON.stringify([...pending].map((i) => drafts[i])) : "1";
    if (next !== raw) storage.setItem(DRAFT_MARK, next);
    raw = next;
  });
}

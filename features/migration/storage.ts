import { isRecord } from "../../lib/is-record";
import { SESSION_ID_PATTERN } from "../../lib/session-ui-state-shared";
import { isToolPreset } from "../../lib/tool-presets";
import { NIGHTLY_STORAGE_PREFIX } from "./legacy";
import { cleanModelChoice } from "./model-choice";

const UPSTREAM_PREFIX = "pi-web:";
export const STORAGE_PREFIX = "pi-web-desktop:";
export const DRAFT_PREFIX = STORAGE_PREFIX + "draft:";
export const MAX_STORED_DRAFTS = 50;
export const MAX_STORED_DRAFT_LENGTH = 20_000;
export const MACHINE_KEY = STORAGE_PREFIX + "machines:v1";
export const TITLE_KEY = STORAGE_PREFIX + "session-title-model";
export const HOME_KEY = STORAGE_PREFIX + "home";
const DRAFT_MARK = STORAGE_PREFIX + "migrated:drafts:v1";

// The nightly already copied upstream values once. A missing value beside its
// marker means it was cleared, not that we should look further back.
function canReadUpstream(storage: Storage, suffix: string) {
  return storage.getItem(NIGHTLY_STORAGE_PREFIX + "migrated:" + suffix) === null;
}

export function readOnce(
  storage: Storage, key: string, clean: (value: string) => string | null, source: "both" | "nightly" = "both",
): string | null {
  const current = storage.getItem(key);
  const suffix = key.slice(STORAGE_PREFIX.length);
  const marker = STORAGE_PREFIX + "migrated:" + suffix;
  if (storage.getItem(marker) !== null) return current;
  if (current !== null) {
    // A conflict is final, even if this value is subsequently removed.
    try { storage.setItem(marker, "1"); } catch { /* Keep the local choice readable at quota. */ }
    return current;
  }
  const old = storage.getItem(NIGHTLY_STORAGE_PREFIX + suffix)
    ?? (source === "both" && canReadUpstream(storage, suffix) ? storage.getItem(UPSTREAM_PREFIX + suffix) : null);
  const value = old === null ? null : clean(old);
  // A refused write must be retryable. A value written by another tab wins.
  if (value !== null && storage.getItem(key) === null) storage.setItem(key, value);
  storage.setItem(marker, "1");
  return storage.getItem(key) ?? value;
}

export function readHome(storage: Storage, path: string) {
  return readOnce(storage, HOME_KEY, (value) => value === path || value === "" ? value : null) === path;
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

// The original sidebar and workspace helpers still pass their logical names.
const preferences = new Map([
  ["sidebar-tab", ["sessions", "files"]],
  ["sidebar-list-mode", ["projects", "recent"]],
  ["sidebar-pins-collapsed", ["true", "false"]],
  ["sidebar-files-collapsed", ["true", "false"]],
  ["sidebar-files-show-ignored", ["true", "false"]],
  ["sidebar-changes-view-mode", ["list", "tree"]],
]);

const TOOL_PRESETS = "tool-preset-by-project";
const rewriteModels = new Set(["prompt-optimization:v1:quick", "prompt-optimization:v1:deep"]);

function readRewriteModel(storage: Storage, key: string) {
  try {
    return readOnce(storage, key, (raw) => {
      const model = cleanModelChoice(raw);
      if (!model) throw new Error("Invalid rewrite model");
      return JSON.stringify(model);
    }, "nightly");
  } catch {
    // As in readPreference, an unreadable selection must block rewriting, not
    // silently send a draft to the chat provider. Never copy the damaged value.
    return "";
  }
}

function presetMap(raw: string | null) {
  if (raw === null) return {};
  try {
    const map: unknown = JSON.parse(raw);
    if (isRecord(map)) return map;
  } catch { /* Ignore malformed legacy maps. */ }
  return null;
}

/** Only restrictions travel, and only on this origin. No global fallback or project list in exports. */
function readToolPresets(storage: Storage) {
  const key = STORAGE_PREFIX + TOOL_PRESETS;
  const marker = STORAGE_PREFIX + "migrated:" + TOOL_PRESETS;
  if (storage.getItem(marker) !== null) return storage.getItem(key);
  const restrictions = new Map<string, string>();
  for (const prefix of [NIGHTLY_STORAGE_PREFIX, UPSTREAM_PREFIX]) {
    if (prefix === UPSTREAM_PREFIX && !canReadUpstream(storage, TOOL_PRESETS)) continue;
    for (const [project, preset] of Object.entries(presetMap(storage.getItem(prefix + TOOL_PRESETS)) ?? {})) {
      if (!project.trim() || project.length > 4096 || /[\p{Cc}]/u.test(project)
        || project === "__proto__" || project === "prototype" || project === "constructor") continue;
      if ((preset === "read-only" || preset === "none") && !restrictions.has(project)) restrictions.set(project, preset);
    }
  }
  const current = storage.getItem(key);
  const map = presetMap(current);
  const merged: Record<string, unknown> = { ...map };
  let changed = false;
  for (const [project, preset] of restrictions) {
    if (Object.hasOwn(merged, project) && isToolPreset(merged[project])) continue;
    merged[project] = preset;
    changed = true;
  }
  const value = changed ? JSON.stringify(merged) : current;
  // A malformed destination is not ours to overwrite. Even at quota, a readable
  // restriction must take effect now; retry the copy on the next read.
  if (map) {
    try {
      if (value !== null && changed) storage.setItem(key, value);
      storage.setItem(marker, "1");
    } catch { /* No marker until the merged map has been saved. */ }
  }
  return value;
}

export function scopedStorage(storage: Storage) {
  const physical = (key: string) => key.replace(/^pi-web:/, STORAGE_PREFIX);
  return {
    getItem(key: string) {
      const name = physical(key);
      if (!name.startsWith(STORAGE_PREFIX)) return storage.getItem(name);
      const suffix = name.slice(STORAGE_PREFIX.length);
      if (suffix === TOOL_PRESETS) return readToolPresets(storage);
      if (rewriteModels.has(suffix)) return readRewriteModel(storage, name);
      const allowed = preferences.get(suffix);
      if (!allowed) return storage.getItem(name);
      return readOnce(storage, name, (value) => allowed.includes(value) ? value : null);
    },
    setItem: (key: string, value: string) => storage.setItem(physical(key), value),
    removeItem(key: string) {
      const name = physical(key);
      const suffix = name.slice(STORAGE_PREFIX.length);
      // Follow chat removes the key. Retire its source even if the user clears
      // the choice before the first read, or after a failed migration.
      if (name.startsWith(STORAGE_PREFIX) && (rewriteModels.has(suffix) || preferences.has(suffix) || suffix === TOOL_PRESETS)) {
        storage.setItem(STORAGE_PREFIX + "migrated:" + suffix, "1");
      }
      storage.removeItem(name);
    },
  };
}

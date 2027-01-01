import { isRecord } from "@pi-web-desktop/contracts/is-record";
import { isToolPreset } from "@pi-web-desktop/contracts/tool-presets";
import { cleanModelChoice } from "@pi-web-desktop/contracts/model-choice";
import { canReadUpstream, NIGHTLY_STORAGE_PREFIX, readOnce, STORAGE_PREFIX, UPSTREAM_PREFIX } from "./storage-migration.ts";

/** The page's `localStorage`, or null on the server or where the browser blocks it. */
export function getLocalStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function getBrowserStorage() {
  const storage = getLocalStorage();
  return storage ? scopedStorage(storage) : null;
}

// The original sidebar and workspace helpers still pass their logical names.
const preferences = new Map([
  ["sidebar-tab", ["sessions", "files"]],
  ["sidebar-list-mode", ["projects", "recent"]],
  ["sidebar-pins-collapsed", ["true", "false"]],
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

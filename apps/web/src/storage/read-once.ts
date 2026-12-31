import { previousName } from "../../../../bin/legacy-identifiers.mjs";

export const NIGHTLY_STORAGE_PREFIX = previousName + ":";
export const UPSTREAM_PREFIX = "pi-web:";
export const STORAGE_PREFIX = "pi-web-desktop:";

// The nightly already copied upstream values once. A missing value beside its
// marker means it was cleared, not that we should look further back.
export function canReadUpstream(storage: Storage, suffix: string) {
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

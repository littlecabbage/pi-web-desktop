import { migrateDrafts, scopedStorage } from "../apps/web/src/storage/migration/storage";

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

export function refillDraftStorage(storage: Storage, discardedKey?: string): void {
  try { migrateDrafts(storage, discardedKey); } catch { /* Keep existing drafts readable even at quota. */ }
}

export function getDraftStorage() {
  const storage = getLocalStorage();
  if (storage) refillDraftStorage(storage);
  return storage;
}

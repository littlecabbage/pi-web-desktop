import { getLocalStorage } from "@pi-web-desktop/component-sdk/storage";
export { getLocalStorage, getBrowserStorage } from "@pi-web-desktop/component-sdk/storage";
import { migrateDrafts } from "./migration/storage.ts";

export function refillDraftStorage(storage: Storage, discardedKey?: string): void {
  try { migrateDrafts(storage, discardedKey); } catch { /* Keep existing drafts readable even at quota. */ }
}

export function getDraftStorage() {
  const storage = getLocalStorage();
  if (storage) refillDraftStorage(storage);
  return storage;
}

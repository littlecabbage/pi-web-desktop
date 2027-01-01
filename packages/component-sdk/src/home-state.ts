import { readOnce, STORAGE_PREFIX } from "@pi-web-desktop/component-sdk/storage-migration";

export const HOME_KEY = STORAGE_PREFIX + "home";

export function readHome(storage: Storage, path: string) {
  return readOnce(storage, HOME_KEY, value => value === path || value === "" ? value : null) === path;
}

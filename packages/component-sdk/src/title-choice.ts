import { cleanModelChoice } from "@pi-web-desktop/contracts/model-choice";
import { readOnce, STORAGE_PREFIX } from "@pi-web-desktop/component-sdk/storage-migration";

export const TITLE_KEY = STORAGE_PREFIX + "session-title-model";

export function readTitleChoice(storage: Storage) {
  return readOnce(storage, TITLE_KEY, (raw) => {
    if (raw === "") return raw; // Explicitly follow the session, not an unset choice.
    const choice = cleanModelChoice(raw);
    return choice ? JSON.stringify(choice) : null;
  });
}

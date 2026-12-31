import { previousName } from "../../bin/legacy-identifiers.js";

// Read-only identifiers from the previous nightly.
export { NIGHTLY_STORAGE_PREFIX } from "../../apps/web/src/storage/read-once";
export const NIGHTLY_BROWSER_FORMAT = previousName + "-desktop/browser";
export const NIGHTLY_STATE_FILENAME = previousName + "-session-state.json";

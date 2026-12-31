import { parseModelRef, type ModelRef } from "@pi-web-desktop/contracts/model-choice";

// Interpreting a damaged or unreadable choice as "follow chat" could send a
// draft to a different provider. Preserve the distinction for migration, too.
export function storedModel<Mode>(key: (mode: Mode) => string) {
  return {
    readPreference(mode: Mode, storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null) {
      try {
        return storage ? storage.getItem(key(mode)) : "";
      } catch {
        return "";
      }
    },
    parsePreference(raw: string | null): ModelRef | null | "invalid" {
      if (raw === null) return null;
      return parseModelRef(raw) ?? "invalid";
    },
    savePreference(mode: Mode, model: ModelRef | null, storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null) {
      if (!storage) return false;
      try {
        if (model) storage.setItem(key(mode), JSON.stringify(model));
        else storage.removeItem(key(mode));
        return true;
      } catch {
        return false;
      }
    },
  };
}

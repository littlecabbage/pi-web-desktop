import { useSyncExternalStore } from "react";
import { getBrowserStorage } from "@pi-web-desktop/component-sdk/storage";
import { storedModel } from "@pi-web-desktop/component-sdk/stored-model";
import type { ModelRef } from "@pi-web-desktop/contracts/model-choice";
import type { Mode } from "../contract";

const key = (mode: Mode) => "pi-web:prompt-optimization:v1:" + mode;
const changed = "pi-web:prompt-optimization-change";

const preference = storedModel(key);
export const parsePreference = preference.parsePreference;

export function readPreference(mode: Mode, storage = getBrowserStorage()) {
  return preference.readPreference(mode, storage);
}

export function savePreference(mode: Mode, model: ModelRef | null, storage = getBrowserStorage()) {
  if (!preference.savePreference(mode, model, storage)) return false;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(changed));
  return true;
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(changed, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(changed, listener);
  };
}

export function usePreference(mode: Mode) {
  return useSyncExternalStore(subscribe, () => readPreference(mode), () => null);
}

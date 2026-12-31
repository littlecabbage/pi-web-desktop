import { useSyncExternalStore } from "react";
import { getBrowserStorage } from "@/lib/browser-storage";
import { parseModelRef, type ModelRef } from "@pi-web-desktop/contracts/model-choice";
import type { Mode } from "./contract";

const key = (mode: Mode) => "pi-web:prompt-optimization:v1:" + mode;
const changed = "pi-web:prompt-optimization-change";

// Keep a damaged or unreadable choice distinct from intentionally following the chat.
export function readPreference(mode: Mode, storage = getBrowserStorage()) {
  try {
    return storage ? storage.getItem(key(mode)) : "";
  } catch {
    return "";
  }
}

export function parsePreference(raw: string | null): ModelRef | null | "invalid" {
  if (raw === null) return null;
  return parseModelRef(raw) ?? "invalid";
}

export function savePreference(mode: Mode, model: ModelRef | null, storage = getBrowserStorage()) {
  if (!storage) return false;
  try {
    if (model) storage.setItem(key(mode), JSON.stringify(model));
    else storage.removeItem(key(mode));
  } catch {
    return false;
  }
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

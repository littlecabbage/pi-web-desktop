"use client";

import { useSyncExternalStore } from "react";

export const CHAT_CONTENT_WIDTH_DEFAULT = 740;
export const CHAT_CONTENT_WIDTH_MIN = 640;
export const CHAT_CONTENT_WIDTH_MAX = 2000;
export const CHAT_CONTENT_WIDTH_PRESETS = [
  { width: 640, label: "settings.widthCompact" },
  { width: 740, label: "settings.widthStandard" },
  { width: 860, label: "settings.widthWide" },
] as const;
export const CHAT_CONTENT_WIDTH_STORAGE_KEY = "pi-chat-content-width";
export const CHAT_CONTENT_FONT_SIZE_DEFAULT = 15;
export const CHAT_CONTENT_FONT_SIZE_MIN = 12;
export const CHAT_CONTENT_FONT_SIZE_MAX = 24;
export const CHAT_CONTENT_FONT_SIZE_STORAGE_KEY = "pi-chat-content-font-size";
export const UI_FONT_SIZE_DEFAULT = 14;
export const UI_FONT_SIZE_MIN = 12;
export const UI_FONT_SIZE_MAX = 18;
export const UI_FONT_SIZE_STORAGE_KEY = "pi-ui-font-size";
export const USER_BUBBLE_TINT_STORAGE_KEY = "pi-user-bubble-tint";
export const COMPOSER_FOCUS_GLOW_STORAGE_KEY = "pi-composer-focus-glow";
export const QUIET_MACHINE_LATENCY_STORAGE_KEY = "pi-quiet-machine-latency";
export const TERMINAL_FONT_SIZE_DEFAULT = CHAT_CONTENT_FONT_SIZE_DEFAULT - 1;

interface ChatAppearance {
  width: number;
  fontSize: number;
  uiFontSize: number;
  userBubbleTint: boolean;
  composerFocusGlow: boolean;
  quietMachineLatency: boolean;
}

const DEFAULT_APPEARANCE: ChatAppearance = {
  width: CHAT_CONTENT_WIDTH_DEFAULT,
  fontSize: CHAT_CONTENT_FONT_SIZE_DEFAULT,
  uiFontSize: UI_FONT_SIZE_DEFAULT,
  userBubbleTint: true,
  composerFocusGlow: true,
  quietMachineLatency: true,
};
let appearance: ChatAppearance | null = null;
const listeners = new Set<() => void>();

export function clampChatContentWidth(value: unknown): number {
  const width = Number(value ?? CHAT_CONTENT_WIDTH_DEFAULT);
  if (!Number.isFinite(width)) return CHAT_CONTENT_WIDTH_DEFAULT;
  return Math.max(CHAT_CONTENT_WIDTH_MIN, Math.min(CHAT_CONTENT_WIDTH_MAX, Math.round(width)));
}

export function clampChatContentFontSize(value: unknown): number {
  const size = Number(value ?? CHAT_CONTENT_FONT_SIZE_DEFAULT);
  if (!Number.isFinite(size)) return CHAT_CONTENT_FONT_SIZE_DEFAULT;
  return Math.max(CHAT_CONTENT_FONT_SIZE_MIN, Math.min(CHAT_CONTENT_FONT_SIZE_MAX, Math.round(size)));
}

export function clampUiFontSize(value: unknown): number {
  const size = Number(value ?? UI_FONT_SIZE_DEFAULT);
  if (!Number.isFinite(size)) return UI_FONT_SIZE_DEFAULT;
  return Math.max(UI_FONT_SIZE_MIN, Math.min(UI_FONT_SIZE_MAX, Math.round(size)));
}

/**
 * The terminal follows the chat font size as code blocks do: the same step, from its own 14px at
 * the chat default (15px chat is a 14px terminal, 18px chat a 17px one).
 */
export function terminalFontSize(chatFontSize: unknown): number {
  return clampChatContentFontSize(chatFontSize) - CHAT_CONTENT_FONT_SIZE_DEFAULT + TERMINAL_FONT_SIZE_DEFAULT;
}

function readStoredPreference(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readStoredBoolean(key: string, fallback: boolean): boolean {
  const raw = readStoredPreference(key);
  if (raw === "true") return true;
  if (raw === "false") return false;
  return fallback;
}

function applyAppearance({ width, fontSize, uiFontSize, userBubbleTint, composerFocusGlow, quietMachineLatency }: ChatAppearance): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.setProperty("--chat-content-max-width", `${width}px`);
  root.style.setProperty("--chat-content-font-size", `${fontSize}px`);
  root.style.setProperty("--ui-font-size", `${uiFontSize}px`);
  root.style.setProperty("--ui-font-size-offset", `${uiFontSize - UI_FONT_SIZE_DEFAULT}px`);
  if (userBubbleTint) delete root.dataset.userTint;
  else root.dataset.userTint = "off";
  if (composerFocusGlow) delete root.dataset.composerGlow;
  else root.dataset.composerGlow = "off";
  if (quietMachineLatency) root.dataset.quietMachineStatus = "true";
  else delete root.dataset.quietMachineStatus;
}

function getSnapshot(): ChatAppearance {
  if (typeof window === "undefined") return DEFAULT_APPEARANCE;
  if (!appearance) {
    appearance = {
      width: clampChatContentWidth(readStoredPreference(CHAT_CONTENT_WIDTH_STORAGE_KEY)),
      fontSize: clampChatContentFontSize(readStoredPreference(CHAT_CONTENT_FONT_SIZE_STORAGE_KEY)),
      uiFontSize: clampUiFontSize(readStoredPreference(UI_FONT_SIZE_STORAGE_KEY)),
      userBubbleTint: readStoredBoolean(USER_BUBBLE_TINT_STORAGE_KEY, true),
      composerFocusGlow: readStoredBoolean(COMPOSER_FOCUS_GLOW_STORAGE_KEY, true),
      quietMachineLatency: readStoredBoolean(QUIET_MACHINE_LATENCY_STORAGE_KEY, true),
    };
    applyAppearance(appearance);
  }
  return appearance;
}

/** Also used by the transcript's skipped rows: a new font size leaves them sized for the old one. */
export function subscribeChatAppearance(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const STORAGE_KEYS: Record<keyof ChatAppearance, string> = {
  width: CHAT_CONTENT_WIDTH_STORAGE_KEY,
  fontSize: CHAT_CONTENT_FONT_SIZE_STORAGE_KEY,
  uiFontSize: UI_FONT_SIZE_STORAGE_KEY,
  userBubbleTint: USER_BUBBLE_TINT_STORAGE_KEY,
  composerFocusGlow: COMPOSER_FOCUS_GLOW_STORAGE_KEY,
  quietMachineLatency: QUIET_MACHINE_LATENCY_STORAGE_KEY,
};

function setNumericPreference(key: "width" | "fontSize" | "uiFontSize", value: number): void {
  const nextValue = key === "width"
    ? clampChatContentWidth(value)
    : key === "uiFontSize"
      ? clampUiFontSize(value)
      : clampChatContentFontSize(value);
  appearance = { ...getSnapshot(), [key]: nextValue };
  applyAppearance(appearance);
  try {
    window.localStorage.setItem(STORAGE_KEYS[key], String(nextValue));
  } catch {
    // Best-effort browser preference persistence.
  }
  listeners.forEach((listener) => listener());
}

function setBooleanPreference(key: "userBubbleTint" | "composerFocusGlow" | "quietMachineLatency", value: boolean): void {
  appearance = { ...getSnapshot(), [key]: value };
  applyAppearance(appearance);
  try {
    window.localStorage.setItem(STORAGE_KEYS[key], String(value));
  } catch {
    // Best-effort browser preference persistence.
  }
  listeners.forEach((listener) => listener());
}

const setWidth = (value: number) => setNumericPreference("width", value);
const setFontSize = (value: number) => setNumericPreference("fontSize", value);
const setUiFontSize = (value: number) => setNumericPreference("uiFontSize", value);
const setUserBubbleTint = (value: boolean) => setBooleanPreference("userBubbleTint", value);
const setComposerFocusGlow = (value: boolean) => setBooleanPreference("composerFocusGlow", value);
const setQuietMachineLatency = (value: boolean) => setBooleanPreference("quietMachineLatency", value);

export function useChatAppearance() {
  const snapshot = useSyncExternalStore(subscribeChatAppearance, getSnapshot, () => DEFAULT_APPEARANCE);
  return {
    ...snapshot,
    setWidth,
    setFontSize,
    setUiFontSize,
    setUserBubbleTint,
    setComposerFocusGlow,
    setQuietMachineLatency,
  };
}

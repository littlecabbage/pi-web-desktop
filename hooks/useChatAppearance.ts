"use client";

import { useSyncExternalStore } from "react";

export const CHAT_CONTENT_WIDTH_DEFAULT = 740;
export const CHAT_CONTENT_WIDTH_MIN = CHAT_CONTENT_WIDTH_DEFAULT;
export const CHAT_CONTENT_WIDTH_MAX = 2000;
export const CHAT_CONTENT_WIDTH_STORAGE_KEY = "pi-chat-content-width";
export const CHAT_CONTENT_FONT_SIZE_DEFAULT = 15;
export const CHAT_CONTENT_FONT_SIZE_MIN = 12;
export const CHAT_CONTENT_FONT_SIZE_MAX = 24;
export const CHAT_CONTENT_FONT_SIZE_STORAGE_KEY = "pi-chat-content-font-size";
export const UI_FONT_SIZE_DEFAULT = 14;
export const UI_FONT_SIZE_MIN = 12;
export const UI_FONT_SIZE_MAX = 18;
export const UI_FONT_SIZE_STORAGE_KEY = "pi-ui-font-size";
export const TERMINAL_FONT_SIZE_DEFAULT = CHAT_CONTENT_FONT_SIZE_DEFAULT - 1;

interface ChatAppearance {
  width: number;
  fontSize: number;
  uiFontSize: number;
}

const DEFAULT_APPEARANCE: ChatAppearance = {
  width: CHAT_CONTENT_WIDTH_DEFAULT,
  fontSize: CHAT_CONTENT_FONT_SIZE_DEFAULT,
  uiFontSize: UI_FONT_SIZE_DEFAULT,
};
let appearance: ChatAppearance | null = null;
const listeners = new Set<() => void>();

export function clampChatContentWidth(value: unknown): number {
  const width = Number(value);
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

function applyAppearance({ width, fontSize, uiFontSize }: ChatAppearance): void {
  if (typeof document === "undefined") return;
  document.documentElement.style.setProperty("--chat-content-max-width", `${width}px`);
  document.documentElement.style.setProperty("--chat-content-font-size", `${fontSize}px`);
  document.documentElement.style.setProperty("--ui-font-size", `${uiFontSize}px`);
  document.documentElement.style.setProperty("--ui-font-size-offset", `${uiFontSize - UI_FONT_SIZE_DEFAULT}px`);
}

function getSnapshot(): ChatAppearance {
  if (typeof window === "undefined") return DEFAULT_APPEARANCE;
  if (!appearance) {
    appearance = {
      width: clampChatContentWidth(readStoredPreference(CHAT_CONTENT_WIDTH_STORAGE_KEY)),
      fontSize: clampChatContentFontSize(readStoredPreference(CHAT_CONTENT_FONT_SIZE_STORAGE_KEY)),
      uiFontSize: clampUiFontSize(readStoredPreference(UI_FONT_SIZE_STORAGE_KEY)),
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
};

function setPreference(key: keyof ChatAppearance, value: number): void {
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

const setWidth = (value: number) => setPreference("width", value);
const setFontSize = (value: number) => setPreference("fontSize", value);
const setUiFontSize = (value: number) => setPreference("uiFontSize", value);

export function useChatAppearance() {
  const snapshot = useSyncExternalStore(subscribeChatAppearance, getSnapshot, () => DEFAULT_APPEARANCE);
  return { ...snapshot, setWidth, setFontSize, setUiFontSize };
}

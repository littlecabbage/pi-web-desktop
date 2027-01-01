import { I18nContext, type I18nContextValue } from "@pi-web-desktop/component-sdk/i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isLocale, loadLocale, localeOptions, resolveBrowserLocale } from "@pi-web-desktop/i18n/locales";
import { enLocale } from "@pi-web-desktop/i18n/messages/en";
import { translateMessage } from "@pi-web-desktop/i18n/format";
import type { Locale, LocalePlugin, TranslationParams } from "@pi-web-desktop/i18n/types";

const LOCALE_STORAGE_KEY = "pi-locale";
/** How long `waitForLocale` holds the page back for its pack before it shows in English. */
const LOCALE_WAIT_MS = 3_000;

function readInitialLocale(): Locale {
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isLocale(stored)) return stored;
  } catch {
    // 隐私模式或存储不可用时继续使用浏览器语言。
  }
  return resolveBrowserLocale(window.navigator.languages.length ? window.navigator.languages : [window.navigator.language]);
}

/**
 * 提供 Pi Web 的界面语言状态和翻译能力。
 *
 * The page comes with English; another language's pack is fetched when it is the reader's. The
 * locale changes together with its messages, so no text is ever half translated.
 * @param props.children React 子节点
 * @param props.waitForLocale Render nothing until the reader's language is there, instead of
 *   English first. For a page the server sends empty anyway.
 * @returns 包含语言上下文的 React 节点
 */
export function I18nProvider({ children, waitForLocale = false }: { children: React.ReactNode; waitForLocale?: boolean }) {
  const [pack, setPack] = useState<LocalePlugin>(enLocale);
  const [ready, setReady] = useState(!waitForLocale);
  // The language asked for last: a slower pack that arrives after another choice is dropped.
  const wantedRef = useRef<Locale>("en");

  const showLocale = useCallback(async (next: Locale) => {
    wantedRef.current = next;
    try {
      const loaded = await loadLocale(next);
      if (wantedRef.current !== next) return;
      setPack(loaded);
      document.documentElement.lang = next;
    } catch {
      // The chunk could not be fetched (offline, or a server updated since): the text stays as it is.
    }
  }, []);

  useEffect(() => {
    const initial = readInitialLocale();
    document.documentElement.lang = "en";
    if (initial === "en") {
      setReady(true);
      return;
    }
    const timer = setTimeout(() => setReady(true), LOCALE_WAIT_MS);
    void showLocale(initial).then(() => {
      clearTimeout(timer);
      setReady(true);
    });
    return () => clearTimeout(timer);
  }, [showLocale]);

  const setLocale = useCallback((next: Locale) => {
    void showLocale(next);
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // 存储失败不影响当前页面内的语言切换。
    }
  }, [showLocale]);

  const value = useMemo<I18nContextValue>(() => {
    const locale = pack.id as Locale;
    const messages = { en: enLocale.messages, [locale]: pack.messages };
    return {
      locale,
      setLocale,
      t: (key: string, params?: TranslationParams) => translateMessage(locale, key, messages, params),
      supportedLocales: localeOptions,
    };
  }, [pack, setLocale]);

  return <I18nContext.Provider value={value}>{ready ? children : null}</I18nContext.Provider>;
}

import { createContext, useContext } from "react";
import type { Locale, LocaleOption, Translate } from "@pi-web-desktop/i18n/types";

export interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Translate;
  supportedLocales: readonly LocaleOption[];
}

export const I18nContext = createContext<I18nContextValue | null>(null);

/**
 * 获取当前组件树中的国际化能力。
 * @returns 当前 locale、翻译函数、语言切换函数和支持的语言列表
 * @throws 当组件不在 I18nProvider 内时抛出异常
 */
export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used inside I18nProvider");
  return context;
}

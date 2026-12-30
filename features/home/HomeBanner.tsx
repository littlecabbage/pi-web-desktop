"use client";

import { useEffect, useRef } from "react";
import { useI18n } from "@/hooks/useI18n";
import { useTheme } from "@/hooks/useTheme";
import { APP_NAME } from "@/lib/brand";
import { homeCopy } from "./copy";
import styles from "./home.module.css";

const pairs = [
  ["light", "dark"], ["mist", "pine"], ["lilac", "dusk"], ["sand", "ember"],
  ["fjord", "slate"], ["contrast-light", "contrast-dark"],
] as const;

export function ThemeSwitch() {
  const { theme, isDark, setThemePreference } = useTheme();
  const { t } = useI18n();
  const [light, dark] = pairs.find(([a, b]) => theme === a || theme === b) ?? pairs[0];
  return (
    <div className={styles.switcher}>
      <button type="button" aria-pressed={!isDark} title={t("settings.themeLight")} aria-label={t("settings.themeLight")}
        onClick={() => isDark && setThemePreference(light)} />
      <button type="button" aria-pressed={isDark} title={t("settings.themeDark")} aria-label={t("settings.themeDark")}
        onClick={() => !isDark && setThemePreference(dark)} />
    </div>
  );
}

export function HomeToolbar({ onReturn, onSearch, onSettings }: {
  onReturn: () => void;
  onSearch: () => void;
  onSettings?: () => void;
}) {
  const { locale, t } = useI18n();
  const copy = homeCopy[locale];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);

  return (
    <div className={styles.toolbar}>
      <h1 id="home-heading" ref={heading} tabIndex={-1} aria-label={copy.title}>
        {APP_NAME}
        <span>v{process.env.NEXT_PUBLIC_APP_VERSION}</span>
      </h1>
      <button type="button" className={styles.searchAction} title={copy.search} aria-label={copy.search} onClick={onSearch}>
        <span>{copy.search}</span>
      </button>
      <ThemeSwitch />
      {onSettings && <button type="button" className={styles.settings} onClick={onSettings}>{t("common.settings")}</button>}
      <button type="button" className={styles.returnAction} title={copy.back} onClick={onReturn}>
        <span>{copy.back}</span>
      </button>
    </div>
  );
}

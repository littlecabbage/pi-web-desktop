"use client";

import { useI18n } from "@/hooks/useI18n";
import { useTheme } from "@/hooks/useTheme";
import { resolveThemeForMode } from "@/lib/theme";
import styles from "./ThemeSwitch.module.css";

export function ThemeSwitch({ className = "" }: { className?: string }) {
  const { theme, isDark, setThemePreference } = useTheme();
  const { t } = useI18n();
  return (
    <div className={styles.switcher + " " + className}>
      <button type="button" aria-pressed={!isDark} title={t("settings.themeLight")} aria-label={t("settings.themeLight")}
        onClick={() => isDark && setThemePreference(resolveThemeForMode(theme, "light"))} />
      <button type="button" aria-pressed={isDark} title={t("settings.themeDark")} aria-label={t("settings.themeDark")}
        onClick={() => !isDark && setThemePreference(resolveThemeForMode(theme, "dark"))} />
    </div>
  );
}

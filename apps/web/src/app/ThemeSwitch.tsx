import { cn, SingleToggleGroup, Toggle } from "@pi-web-desktop/ui/ui";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { useTheme } from "@web/platform/useTheme";
import styles from "./ThemeSwitch.module.css";

export function ThemeSwitch({ className }: { className?: string }) {
  const { isDark, setThemePreference } = useTheme();
  const { t } = useI18n();
  return (
    <SingleToggleGroup<"light" | "dark">
      className={cn("workspace-segments workspace-icons", className)}
      aria-label={t("settings.appearance")}
      value={isDark ? "dark" : "light"}
      onValueChange={setThemePreference}
    >
      <Toggle value="light" className="workspace-segment" title={t("settings.themeLight")} aria-label={t("settings.themeLight")}>
        <span className={styles.sun} aria-hidden="true" />
      </Toggle>
      <Toggle value="dark" className="workspace-segment" title={t("settings.themeDark")} aria-label={t("settings.themeDark")}>
        <span className={styles.moon} aria-hidden="true" />
      </Toggle>
    </SingleToggleGroup>
  );
}

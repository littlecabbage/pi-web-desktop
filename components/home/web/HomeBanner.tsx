import { useEffect, useRef } from "react";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import type { WorkspaceToolbarProps } from "@pi-web-desktop/component-sdk/web";
import { APP_NAME } from "@pi-web-desktop/contracts/brand";
import { Button } from "@pi-web-desktop/ui/ui";
import { homeCopy } from "./copy";
import styles from "./home.module.css";

export function HomeToolbar({ onSearch, onSettings, ThemeSwitch }: WorkspaceToolbarProps) {
  const { locale, t } = useI18n();
  const copy = homeCopy[locale];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);

  return (
    <div className={styles.toolbar}>
      <h1 id="home-heading" ref={heading} tabIndex={-1} aria-label={copy.title}>
        {APP_NAME}
        <span>v{process.env.PI_WEB_DESKTOP_VERSION}</span>
      </h1>
      <Button variant="secondary" size="sm" className={`${styles.searchAction} justify-start`} title={copy.search} aria-label={copy.search} onClick={onSearch}>
        <span>{copy.search}</span>
        <kbd className={styles.kbd} aria-hidden="true">⌘K</kbd>
      </Button>
      <ThemeSwitch className={styles.toolbarTheme} />
      {onSettings && <Button variant="ghost" size="sm" className={styles.settings} onClick={onSettings}>{t("common.settings")}</Button>}
    </div>
  );
}

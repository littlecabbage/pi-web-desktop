"use client";

import { useEffect, useRef } from "react";
import { useI18n } from "@/hooks/useI18n";
import { ThemeSwitch } from "@web/app/ThemeSwitch";
import { APP_NAME } from "@/lib/brand";
import { homeCopy } from "./copy";
import styles from "./home.module.css";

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
        <kbd className={styles.kbd} aria-hidden="true">⌘K</kbd>
      </button>
      <ThemeSwitch className={styles.toolbarTheme} />
      {onSettings && <button type="button" className={styles.settings} onClick={onSettings}>{t("common.settings")}</button>}
      <button type="button" className={styles.returnAction} title={copy.back} onClick={onReturn}>
        <span>{copy.back}</span>
      </button>
    </div>
  );
}

"use client";

import { useLayoutEffect } from "react";
import { useI18n } from "@/hooks/useI18n";
import { homeCopy } from "./copy";
import styles from "./home.module.css";

interface Props {
  active: boolean;
  onOpen: () => void;
  onWidthChange: () => void;
}

export function HomeEntry({ active, onOpen, onWidthChange }: Props) {
  const { locale, t } = useI18n();
  const title = homeCopy[locale].title;
  useLayoutEffect(() => { onWidthChange(); }, [onWidthChange, title]);

  return (
    <button
      type="button"
      className={styles.entry}
      aria-current={active ? "page" : undefined}
      aria-label={title}
      title={`${title} · ${t("sidebar.brandLabel", {
        app: process.env.PI_WEB_DESKTOP_VERSION ?? "0.0.0",
        pi: process.env.PI_WEB_DESKTOP_PI_VERSION ?? "0.0.0",
      })}`}
      onClick={onOpen}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m3 10 9-7 9 7M5 9v12h5v-6h4v6h5V9" />
      </svg>
      <span className={styles.entryLabel}>{title}</span>
    </button>
  );
}

export function ProjectsAction({ onOpen }: { onOpen(): void }) {
  const { locale } = useI18n();
  return (
    <button
      type="button"
      className="sidebar-footer-button"
      onClick={onOpen}
      title={homeCopy[locale].allProjects}
      aria-label={homeCopy[locale].allProjects}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
      <span>{homeCopy[locale].allProjects}</span>
    </button>
  );
}

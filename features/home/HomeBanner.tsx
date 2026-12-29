"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { ClockIcon, FolderIcon, SearchIcon } from "@/components/SidebarIcons";
import { useI18n } from "@/hooks/useI18n";
import { APP_NAME } from "@/lib/brand";
import { homeCopy } from "./copy";
import styles from "./home.module.css";

export function HomeToolbar({ onReturn }: { onReturn: () => void }) {
  const { locale } = useI18n();
  const copy = homeCopy[locale];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);

  return (
    <div className={styles.toolbar}>
      <h1 id="home-heading" ref={heading} tabIndex={-1}>{copy.title}</h1>
      <button type="button" className={styles.returnAction} onClick={onReturn}>
        <svg className={styles.backArrow} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 12H5M11 6l-6 6 6 6" />
        </svg>
        {copy.back}
      </button>
    </div>
  );
}

export function HomeBanner({ onSearch, onOpenFolder }: { onSearch: () => void; onOpenFolder: (opener: HTMLElement) => void }) {
  const { locale } = useI18n();
  const copy = homeCopy[locale];
  const versions = [
    ["", process.env.NEXT_PUBLIC_APP_VERSION],
    ["Pi", process.env.NEXT_PUBLIC_PI_VERSION],
  ].filter(([, version]) => version);

  return (
    <div className={styles.banner}>
      <div className={styles.brand}>
        <Image className={styles.brandIcon} src="/icons/icon-192.png" alt="" width={64} height={64} unoptimized />
        <div className={styles.brandText}>
          <span className={styles.wordmark} dir="ltr">{APP_NAME}</span>
          {versions.length > 0 && (
            <div className={styles.versions} dir="ltr">
              {versions.map(([name, version]) => <span key={name}>{name && name + " "}v{version}</span>)}
            </div>
          )}
        </div>
      </div>
      <div className={styles.bannerActions}>
        <button type="button" className={styles.searchAction} onClick={onSearch}>
          <SearchIcon size={19} />
          <span>{copy.search}</span>
        </button>
        <button type="button" className={styles.openAction} onClick={(event) => onOpenFolder(event.currentTarget)}>
          <FolderIcon size={20} />
          <span>{copy.openProject}</span>
        </button>
      </div>
    </div>
  );
}

export function HomeSortLabel() {
  const { locale } = useI18n();
  return <span className={styles.sortLabel}><ClockIcon size={15} />{homeCopy[locale].sortLabel}</span>;
}

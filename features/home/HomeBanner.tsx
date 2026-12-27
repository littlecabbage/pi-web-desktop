"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { ClockIcon, FolderIcon, SearchIcon } from "@/components/SidebarIcons";
import { useI18n } from "@/hooks/useI18n";
import piIcon from "@/public/icons/icon-192.png";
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
    ["Pi Web", process.env.NEXT_PUBLIC_APP_VERSION],
    ["Pi", process.env.NEXT_PUBLIC_PI_VERSION],
  ].filter(([, version]) => version);

  return (
    <div className={styles.banner}>
      <div className={styles.brand}>
        <Image className={styles.brandIcon} src={piIcon} alt="" width={64} height={64} unoptimized />
        <div className={styles.brandText}>
          <svg className={styles.wordmark} viewBox="0 0 32 7" role="img" aria-label="Pi Web" shapeRendering="crispEdges">
            <path fill="currentColor" d="M0 0h4v1h-4zM6 0h5v1h-5zM15 0h1v1h-1zM19 0h1v1h-1zM21 0h5v1h-5zM27 0h4v1h-4zM0 1h1v1h-1zM4 1h1v1h-1zM8 1h1v1h-1zM15 1h1v1h-1zM19 1h1v1h-1zM21 1h1v1h-1zM27 1h1v1h-1zM31 1h1v1h-1zM0 2h1v1h-1zM4 2h1v1h-1zM8 2h1v1h-1zM15 2h1v1h-1zM19 2h1v1h-1zM21 2h1v1h-1zM27 2h1v1h-1zM31 2h1v1h-1zM0 3h4v1h-4zM8 3h1v1h-1zM15 3h1v1h-1zM17 3h1v1h-1zM19 3h1v1h-1zM21 3h4v1h-4zM27 3h4v1h-4zM0 4h1v1h-1zM8 4h1v1h-1zM15 4h1v1h-1zM17 4h1v1h-1zM19 4h1v1h-1zM21 4h1v1h-1zM27 4h1v1h-1zM31 4h1v1h-1zM0 5h1v1h-1zM8 5h1v1h-1zM15 5h1v1h-1zM17 5h1v1h-1zM19 5h1v1h-1zM21 5h1v1h-1zM27 5h1v1h-1zM31 5h1v1h-1zM0 6h1v1h-1zM6 6h5v1h-5zM16 6h1v1h-1zM18 6h1v1h-1zM21 6h5v1h-5zM27 6h4v1h-4z"/>
          </svg>
          {versions.length > 0 && (
            <div className={styles.versions} dir="ltr">
              {versions.map(([name, version]) => <span key={name}>{name} v{version}</span>)}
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

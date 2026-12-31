"use client";

import { useState, type ComponentPropsWithRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BranchIcon, FolderIcon, MoreIcon, RefreshIcon, SearchIcon } from "@pi-web-desktop/ui/SidebarIcons";
import { SidebarMenu } from "@web/workspace/SidebarMenu";
import { useI18n } from "@/hooks/useI18n";
import styles from "./desktop-files.module.css";

// The host stays mounted when the right rail closes. A null host means the
// desktop rail is about to mount, not that the mobile drawer should take over.
export function FilesDestination({ host, ...props }: ComponentPropsWithRef<"div"> & { host?: HTMLElement | null }) {
  if (host === undefined) return <div {...props} />;
  if (!host) return null;
  return createPortal(<div {...props} className={`${props.className} ${styles.panel}`} />, host);
}

export type DesktopFilesView = "files" | "changes" | "graph";

interface HeaderProps {
  view: DesktopFilesView;
  hasGraph: boolean;
  count: number;
  branch?: string | null;
  onChange: (view: DesktopFilesView) => void;
  onClose?: () => void;
  refresh?: ReactNode;
}

export function DesktopFilesHeader({ view, hasGraph, count, branch, onChange, onClose, refresh }: HeaderProps) {
  const { t } = useI18n();
  return (
    <div className={`sidebar-header ${styles.header}`}>
      <div className={styles.tabGroup} role="group" aria-label={t("sidebar.tabFiles")}>
        <button type="button" className={`sidebar-tab${view === "files" ? " is-selected" : ""}`}
          aria-pressed={view === "files"} onClick={() => onChange("files")}>
          <FolderIcon className="sidebar-tab-icon" size={14} />
          {t("sidebar.tabFiles")}
        </button>
        <button type="button" className={`sidebar-tab${view === "changes" ? " is-selected" : ""}`}
          aria-pressed={view === "changes"} onClick={() => onChange("changes")} title={t("sidebar.changedFiles", { count })}>
          <BranchIcon className="sidebar-tab-icon" size={14} />
          {t("files.tabChanges")}
          {count > 0 && <span className="sidebar-tab-count" aria-hidden="true">{count}</span>}
        </button>
        {hasGraph && (
          <button type="button" className={`sidebar-tab${view === "graph" ? " is-selected" : ""}`}
            aria-pressed={view === "graph"} onClick={() => onChange("graph")}>
            {t("files.tabGraph")}
          </button>
        )}
      </div>
      <span className="sidebar-header-spacer" />
      {branch && (
        <span className={styles.branch} dir="ltr" title={branch}>
          <BranchIcon size={12} />
          <span>{branch}</span>
        </span>
      )}
      {(view === "changes" || view === "graph") && refresh}
      <button type="button" className="sidebar-search-toggle" aria-label={t("files.hidePanel")}
        title={t("files.hidePanel")} onClick={onClose}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" /><path d="M15 3v18m-8-12 3 3-3 3" />
        </svg>
      </button>
    </div>
  );
}

interface ActionsProps {
  children: ReactNode;
  searchOpen: boolean;
  onSearch: () => void;
  onRefresh: () => void;
  showIgnored: boolean;
  onToggleIgnored: () => void;
}

export function DesktopFileActions({ children, searchOpen, onSearch, onRefresh, showIgnored, onToggleIgnored }: ActionsProps) {
  const { t } = useI18n();
  const [opener, setOpener] = useState<HTMLButtonElement | null>(null);
  return (
    <div className={styles.actions} role="group" aria-label={t("sidebar.fileActions")}>
      {children}
      <button type="button" className={`sidebar-tool-button${searchOpen ? " is-active" : ""}`}
        onClick={onSearch} aria-expanded={searchOpen} aria-controls="file-search-input"
        title={t("sidebar.searchFiles")} aria-label={t("sidebar.searchFiles")}>
        <SearchIcon size={14} />
      </button>
      <button type="button" className={`sidebar-tool-button${opener ? " is-active" : ""}`}
        title={t("files.more")} aria-label={t("files.more")} aria-haspopup="menu"
        aria-expanded={!!opener} onClick={(event) => setOpener(opener ? null : event.currentTarget)}>
        <MoreIcon size={14} />
      </button>
      {opener && (
        <SidebarMenu
          open
          sheet={false}
          anchor={{ kind: "rect", rect: opener.getBoundingClientRect(), align: "end" }}
          ariaLabel={t("sidebar.fileActions")}
          cancelLabel={t("sidebar.cancel")}
          returnFocusTo={opener}
          onClose={() => setOpener(null)}
          items={[
            { type: "item", id: "refresh", label: t("sidebar.refreshExplorer"), icon: <RefreshIcon />, onSelect: onRefresh },
            { type: "item", id: "ignored", label: t("sidebar.showIgnoredFiles"), checked: showIgnored, onSelect: onToggleIgnored },
          ]}
        />
      )}
    </div>
  );
}

import type { ComponentPropsWithRef, ReactNode } from "react";
import { createPortal } from "react-dom";
import { CheckIcon, CloseIcon, FileIcon, FolderIcon, FolderPlusIcon, MoreIcon, RefreshIcon, SearchIcon, UploadIcon } from "@pi-web-desktop/ui/SidebarIcons";
import {
  Badge, Button, IconButton, Menu, MenuCheckboxItem, MenuCheckboxItemIndicator, MenuItem, MenuPopup, MenuPortal, MenuPositioner, MenuTrigger,
  SingleToggleGroup, Toggle,
} from "@pi-web-desktop/ui/ui";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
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
  onChange: (view: DesktopFilesView) => void;
  onOverlayClose?: () => void;
  onRefresh?: () => void;
  refreshed?: boolean;
}

export function DesktopFilesHeader({ view, hasGraph, count, onChange, onOverlayClose, onRefresh, refreshed }: HeaderProps) {
  const { t } = useI18n();
  const views: DesktopFilesView[] = hasGraph ? ["files", "changes", "graph"] : ["files", "changes"];
  const labels = { files: t("sidebar.tabFiles"), changes: t("files.tabChanges"), graph: t("files.tabGraph") };
  return (
    <div className={styles.header}>
      <SingleToggleGroup
        className={styles.tabGroup}
        aria-label={labels.files}
        value={view}
        onValueChange={onChange}
        onReselect={onChange}
      >
        {views.map((id) => (
          <Toggle key={id} value={id} className="workspace-tab"
            title={id === "changes" ? t("sidebar.changedFiles", { count }) : labels[id]}>
            <span className="truncate">{labels[id]}</span>
            {id === "changes" && count > 0 && (
              <Badge aria-hidden="true" data-change-count={count} className="shrink-0 border-0 bg-accent-surface/65 px-1 tabular-nums">
                {count > 99 ? "99+" : count}
              </Badge>
            )}
          </Toggle>
        ))}
      </SingleToggleGroup>
      <span className="flex-1" />
      {view !== "files" && onRefresh && (
        <IconButton aria-label={t("sidebar.refreshExplorer")} title={t("sidebar.refreshExplorer")} onClick={onRefresh}>
          {refreshed ? <CheckIcon size={14} className="text-success" /> : <RefreshIcon size={14} />}
        </IconButton>
      )}
      {onOverlayClose && (
        <IconButton className={styles.overlayClose} aria-label={t("files.hidePanel")} title={t("files.hidePanel")} onClick={onOverlayClose}>
          <CloseIcon size={14} />
        </IconButton>
      )}
    </div>
  );
}

interface ActionsProps {
  onUpload: (kind: "files" | "folder") => void;
  uploadBusy: boolean;
  onCreateFolder: () => void;
  searchOpen: boolean;
  onSearch: () => void;
  onRefresh: () => void;
  showIgnored: boolean;
  onToggleIgnored: () => void;
}

function ActionsMenu({ label, trigger, children }: { label: string; trigger: ReactNode; children: ReactNode }) {
  return (
    <Menu modal={false}>
      {trigger}
      <MenuPortal>
        <MenuPositioner align="end" sideOffset={4} collisionPadding={8} positionMethod="fixed" className="z-[400]">
          <MenuPopup aria-label={label} className="motion-open-down w-[208px] max-w-[calc(100vw-16px)]"
            onContextMenu={(event) => event.preventDefault()}>
            {children}
          </MenuPopup>
        </MenuPositioner>
      </MenuPortal>
    </Menu>
  );
}

export function DesktopFileActions({
  onUpload, uploadBusy, onCreateFolder, searchOpen, onSearch, onRefresh, showIgnored, onToggleIgnored,
}: ActionsProps) {
  const { t } = useI18n();
  return (
    <div className={styles.actions} role="group" aria-label={t("sidebar.fileActions")}>
      <ActionsMenu
        label={t("sidebar.uploadFilesTitle")}
        trigger={
          <MenuTrigger
            render={<Button variant="ghost" size="sm" className="min-w-0 shrink px-2 text-[length:var(--workspace-control-size)] aria-expanded:bg-sidebar-selected" />}
            title={t("sidebar.uploadFilesTitle")}
            aria-label={t("sidebar.uploadFilesTitle")}
            disabled={uploadBusy}
          >
            <UploadIcon size={14} className="shrink-0" />
            <span className="truncate">{t("files.upload")}</span>
          </MenuTrigger>
        }
      >
        <MenuItem onClick={() => onUpload("files")}><FileIcon size={14} />{t("sidebar.uploadFiles")}</MenuItem>
        <MenuItem onClick={() => onUpload("folder")}><FolderIcon size={14} />{t("sidebar.uploadFolder")}</MenuItem>
      </ActionsMenu>
      <Button variant="ghost" size="sm" className="min-w-0 shrink px-2 text-[length:var(--workspace-control-size)]"
        onClick={onCreateFolder} title={t("files.newFolder")}>
        <FolderPlusIcon size={14} className="shrink-0" />
        <span className="truncate">{t("files.newFolder")}</span>
      </Button>
      <IconButton className="ms-auto" onClick={onSearch} aria-expanded={searchOpen} aria-controls="file-search-input"
        title={t("sidebar.searchFiles")} aria-label={t("sidebar.searchFiles")}>
        <SearchIcon size={14} />
      </IconButton>
      <ActionsMenu label={t("sidebar.fileActions")} trigger={
        <MenuTrigger render={<IconButton />} title={t("files.more")} aria-label={t("files.more")}>
          <MoreIcon size={14} />
        </MenuTrigger>
      }>
        <MenuItem onClick={onRefresh}>
          <RefreshIcon size={14} className="shrink-0 text-muted-foreground" />
          {t("sidebar.refreshExplorer")}
        </MenuItem>
        <MenuCheckboxItem checked={showIgnored} onCheckedChange={onToggleIgnored} closeOnClick>
          <MenuCheckboxItemIndicator keepMounted className="shrink-0 data-[unchecked]:invisible">
            <CheckIcon size={14} />
          </MenuCheckboxItemIndicator>
          {t("sidebar.showIgnoredFiles")}
        </MenuCheckboxItem>
      </ActionsMenu>
    </div>
  );
}

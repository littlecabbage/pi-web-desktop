import type { ReactNode } from "react";
import { apiPath } from "@pi-web-desktop/component-sdk/client";
import { DownloadIcon, MoreIcon } from "@pi-web-desktop/ui/SidebarIcons";
import {
  Badge, IconButton, Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuPortal, MenuPositioner,
  MenuTrigger, SingleToggleGroup, Toggle, buttonVariants, cn,
} from "@pi-web-desktop/ui/ui";
import { getFileApiUrl } from "@web/workspace/files/viewer/useFileWatch";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { getFileName, getRelativeFilePath } from "@pi-web-desktop/contracts/file-paths";
import type { FileViewerDisplayMode } from "@web/workspace/files/viewer/file-viewer-state";
import type { MessageKey } from "@pi-web-desktop/i18n/types";
import styles from "./file-viewer.module.css";

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const DISPLAY_MODE_KEYS: Record<FileViewerDisplayMode, MessageKey> = {
  source: "files.viewSource",
  preview: "files.viewPreview",
  split: "files.viewSplit",
  diff: "files.viewDiff",
};

interface FileTarget {
  filePath: string;
  sourceSessionId?: string | null;
}

function downloadProps({ filePath, sourceSessionId }: FileTarget) {
  return {
    href: apiPath(getFileApiUrl(filePath, "download", sourceSessionId)),
    download: getFileName(filePath),
  };
}

export function FileDownload(target: FileTarget) {
  const { t } = useI18n();
  return (
    <a {...downloadProps(target)} className={buttonVariants({ variant: "outline", size: "sm" })}>
      <DownloadIcon size={14} />
      {t("files.download")}
    </a>
  );
}

interface ToolbarProps extends FileTarget {
  cwd?: string;
  metadata: string;
  /** A deleted file only has its diff. It cannot be watched or downloaded. */
  watching: boolean | null;
  children?: ReactNode;
  modes?: {
    options: FileViewerDisplayMode[];
    value: FileViewerDisplayMode;
    onValueChange: (value: FileViewerDisplayMode) => void;
  };
}

export function FileViewerToolbar({ filePath, sourceSessionId, cwd, metadata, watching, modes, children }: ToolbarProps) {
  const { t } = useI18n();
  const sync = t(watching ? "i18n.liveSync" : "i18n.notWatching");
  const download = watching === null ? null : downloadProps({ filePath, sourceSessionId });
  return (
    <div className={cn(styles.toolbar, "file-viewer-toolbar shrink-0 border-b border-border bg-background")}>
      <div className={styles.row}>
        <span className={styles.path} title={filePath} dir="auto">{getRelativeFilePath(filePath, cwd)}</span>
        {modes && modes.options.length > 1 && (
          <SingleToggleGroup
            aria-label={t("i18n.fileViewMode")}
            value={modes.value}
            onValueChange={modes.onValueChange}
            className={cn("workspace-segments", styles.modes)}
          >
            {modes.options.map((mode) => (
              <Toggle
                key={mode}
                value={mode}
                title={mode === "diff" ? t("i18n.compareHead") : undefined}
                className="workspace-segment"
              >
                {t(DISPLAY_MODE_KEYS[mode])}
              </Toggle>
            ))}
          </SingleToggleGroup>
        )}
        <div className={styles.actions}>
          {download ? (
            <span
              role="status"
              title={sync}
              aria-label={sync}
              className={cn("mx-1.5 size-1.5 shrink-0 rounded-full", watching ? "bg-success" : "border border-text-dim")}
            />
          ) : <Badge variant="destructive" title={filePath}>{metadata}</Badge>}
          {children}
          {download && (
            <Menu modal={false}>
              <MenuTrigger render={<IconButton />} title={t("files.more")} aria-label={t("files.more")}>
                <MoreIcon size={14} />
              </MenuTrigger>
              <MenuPortal>
                <MenuPositioner align="end" sideOffset={4} collisionPadding={8} positionMethod="fixed" className="z-[400]">
                  <MenuPopup aria-label={t("sidebar.fileActions")} className="max-w-[min(20rem,calc(100vw-16px))]">
                    <MenuGroup>
                      <MenuGroupLabel className="wrap-anywhere">
                        <span className="block text-foreground" dir="auto">{filePath}</span>
                        {metadata} · {sync}
                      </MenuGroupLabel>
                      <MenuItem render={<a {...download} />}>
                        <DownloadIcon size={14} />
                        {t("i18n.downloadFile")}
                      </MenuItem>
                    </MenuGroup>
                  </MenuPopup>
                </MenuPositioner>
              </MenuPortal>
            </Menu>
          )}
        </div>
      </div>
    </div>
  );
}

import { useMemo, useState } from "react";
import { apiPath } from "@pi-web-desktop/component-sdk/client";
import { PanelState, cn } from "@pi-web-desktop/ui/ui";
import { getFileApiUrl, useFileWatch } from "@web/workspace/files/viewer/useFileWatch";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { getFileName } from "@pi-web-desktop/contracts/file-paths";
import {
  DOCX_PREVIEW_MAX_BYTES, documentPreviewKind, getFileExt, isAudioPath, isImagePath, isVideoPath,
} from "@pi-web-desktop/contracts/file-types";
import { FileViewerToolbar, formatSize } from "../viewer/FileViewerToolbar";
import styles from "../viewer/file-viewer.module.css";

type MediaKind = "image" | "audio" | "video" | "pdf" | "docx";

export function mediaPreviewKind(filePath: string): MediaKind | null {
  if (isImagePath(filePath)) return "image";
  if (isAudioPath(filePath)) return "audio";
  if (isVideoPath(filePath)) return "video";
  return documentPreviewKind(filePath);
}

// Each load of a media or document preview gets a URL new to this page. The
// browser shows an image it already holds for a URL again, whatever the
// response's Cache-Control, so a counter local to one viewer (1 on every mount)
// showed a closed and reopened tab's old picture.
let previewLoads = 0;
function usePreviewUrl(filePath: string, type: "read" | "preview", sourceSessionId: string | null | undefined, bust: number): string {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a new `bust` asks for a new load
  return useMemo(() => apiPath(getFileApiUrl(filePath, type, sourceSessionId, { v: ++previewLoads })), [filePath, type, sourceSessionId, bust]);
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return "";
  const totalSeconds = Math.round(seconds);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

interface Props {
  kind: MediaKind;
  filePath: string;
  cwd?: string;
  sourceSessionId?: string | null;
  initialPage?: number;
  watchEnabled: boolean;
}

export function FileMediaViewer({ kind, filePath, cwd, sourceSessionId, initialPage, watchEnabled }: Props) {
  const { t } = useI18n();
  const [details, setDetails] = useState("");
  const { watching, bust, size, error, setError } = useFileWatch({
    filePath,
    sourceSessionId,
    enabled: watchEnabled,
    onNewContent: () => setDetails(""),
    // The document size decides whether a DOCX previews, even in an inactive tab.
    readMetaAtOnce: kind === "docx" || kind === "pdf",
    tooLarge: (bytes) => kind === "docx" && bytes > DOCX_PREVIEW_MAX_BYTES ? "DOCX too large for preview (>10MB)" : null,
  });
  const page = kind === "pdf" && initialPage && initialPage > 0 ? `#page=${initialPage}` : "";
  const src = usePreviewUrl(filePath, kind === "docx" ? "preview" : "read", sourceSessionId, bust) + page;
  const format = kind === "docx" ? "docx preview" : getFileExt(filePath);
  const metadata = [format, details, size != null && formatSize(size)].filter(Boolean).join(" · ");

  function preview() {
    // Browsers can still offer native player controls after a playback error.
    if (kind === "audio" || kind === "video") {
      const Player = kind;
      return (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-secondary p-6">
          <div className={kind === "video" ? "flex h-full min-h-0 w-full max-w-[960px] flex-col items-center justify-center" : "w-full max-w-[680px]"}>
            {error && <PanelState tone="error" className="text-center">{error}</PanelState>}
            <Player
              key={src}
              controls
              playsInline={kind === "video"}
              preload="metadata"
              src={src}
              onLoadedMetadata={(event) => setDetails(formatDuration(event.currentTarget.duration))}
              onError={() => setError(t(kind === "video" ? "files.videoLoadFailed" : "files.audioLoadFailed"))}
              className={kind === "video" ? "max-h-full max-w-full" : "w-full"}
            />
          </div>
        </div>
      );
    }
    if (error) return <PanelState tone="error" className="text-center">{error}</PanelState>;
    if (kind === "image") {
      return (
        <div className={cn(styles.checkerboard, "flex flex-1 items-center justify-center overflow-auto bg-secondary p-4")}>
          <img
            src={src}
            alt={filePath}
            onLoad={({ currentTarget }) => setDetails(`${currentTarget.naturalWidth} × ${currentTarget.naturalHeight}`)}
            onError={() => setError(t("files.imageLoadFailed"))}
            className="max-h-full max-w-full object-contain shadow-md"
          />
        </div>
      );
    }
    return (
      <iframe
        key={src}
        src={src}
        sandbox={kind === "pdf" ? undefined : "allow-same-origin"}
        title={t("i18n.previewFile", { file: getFileName(filePath) })}
        className={cn("min-h-0 w-full flex-1 border-0", kind === "pdf" ? "bg-background" : "bg-secondary")}
      />
    );
  }

  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden">
      <FileViewerToolbar
        filePath={filePath}
        cwd={cwd}
        sourceSessionId={sourceSessionId}
        watching={watching}
        metadata={metadata}
      />
      {preview()}
    </div>
  );
}

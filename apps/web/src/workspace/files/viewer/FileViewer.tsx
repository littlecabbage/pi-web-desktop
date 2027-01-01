import { apiFetch as fetch, apiPath } from "@pi-web-desktop/component-sdk/client";
import { useEffect, useState, useRef, useCallback, useMemo, type MouseEvent } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import { usePrismLanguage } from "@web/content/highlighting/usePrismLanguages";
import { HTML_PREVIEW_MAX_BYTES, type TextEditBlockReason } from "@pi-web-desktop/contracts/file-types";
import { getFileDirectory, getFileName, getRelativeFilePath } from "@pi-web-desktop/contracts/file-paths";
import { fileVersion } from "@pi-web-desktop/contracts/file-version";
import { injectSandboxedHtmlPolyfill } from "@pi-web-desktop/session-content/html-sandbox-polyfill";
import { HTML_PREVIEW_SANDBOX } from "@pi-web-desktop/contracts/html-preview-sandbox";
import { parsePickedLines, PICK_CANCEL, PICK_DONE, PICK_HELLO, PICK_READY, PICK_SET, pickedMentionPath } from "@pi-web-desktop/session-content/html-preview-pick-client";
import { HIDDEN_PAGE_GRACE_MS, usePageHiddenFor } from "@/hooks/usePageHidden";
import { getFileApiUrl } from "@web/workspace/files/viewer/useFileWatch";
import { resolveLocalFileHref, resolveLocalFileLink, shouldOpenLocalFileInApp } from "@web/content/file-links/file-links";
import { splitMarkdownMetadata } from "@web/content/markdown/frontmatter";
import {
  isExternalMarkdownHref,
  jumpToMarkdownFragment,
  markdownAppUrlTransform,
  markdownPreviewRehypePlugins,
  markdownPreviewRemarkPlugins,
  markdownUrlTransform,
  normalizeDisplayMath,
} from "@web/content/markdown/markdown";
import { CodeBlock, MermaidBlock } from "@web/content/diagrams/MermaidBlock";
import { PlantUmlBlock } from "@web/content/diagrams/PlantUmlBlock";
import { isPlantUmlLang } from "@web/content/diagrams/plantuml";
import { DelimitedTable } from "../preview/DelimitedTable";
import { FrontmatterCard } from "../preview/FrontmatterCard";
import { FileTextEditor } from "../editor/FileTextEditor";
import { isFileDraftDirty } from "@web/workspace/files/drafts/file-drafts";
import type { MessageKey } from "@pi-web-desktop/i18n/types";
import { Button, IconButton, PanelState } from "@pi-web-desktop/ui/ui";
import { FileMediaViewer, mediaPreviewKind } from "../preview/FileMediaViewer";
import { FileDownload, FileViewerToolbar, formatSize } from "./FileViewerToolbar";
import { MentionIcon, PencilIcon } from "@pi-web-desktop/ui/SidebarIcons";
import { isOneSidedPatch } from "@web/content/diff/patch";
import { useLazyMarkdownPlugins } from "@web/content/markdown/useLazyMarkdownPlugins";
import type { FileViewerDisplayMode as DisplayMode } from "@web/workspace/files/viewer/file-viewer-state";
import { FILE_CODE_STYLE, fileSourceView } from "@web/workspace/files/viewer/file-viewer-source";
import type { Props } from "./viewer-types";
import {
  scrollToSourceLines,
  type SelectedLineRange,
  getSelectedSourceLineRange,
  highlightedSourceView,
  lightweightSourceRows,
} from "./SourceCode";
import { type DiffLayout, MemoizedDiffView } from "./FileDiff";
import { useFileContent } from "./useFileContent";

export type { FileViewerState } from "@web/workspace/files/viewer/file-viewer-state";

const NOT_EDITABLE_KEYS: Record<TextEditBlockReason, MessageKey> = {
  size: "files.notEditableSize",
  encoding: "files.notEditableEncoding",
  lineEndings: "files.notEditableLineEndings",
  access: "files.notEditableAccess",
};

export function FileViewer({
  filePath,
  cwd,
  sourceSessionId,
  onOpenFile,
  onMentionLines,
  onAtMention,
  renderQuote,
  gitRefreshKey,
  initialDisplayMode,
  initialState,
  initialPage,
  initialLines,
  onStateChange,
  watchEnabled: watchRequested = true,
}: Props) {
  // A page hidden past the grace lets go of its file watch (#1283: one browser
  // connection each); the watch's `connected` on return re-reads the file if it
  // changed meanwhile.
  const pageHidden = usePageHiddenFor(HIDDEN_PAGE_GRACE_MS);
  const watchEnabled = watchRequested && !pageHidden;
  const media = mediaPreviewKind(filePath);
  if (media) {
    return (
      <FileMediaViewer
        kind={media}
        filePath={filePath}
        cwd={cwd}
        sourceSessionId={sourceSessionId}
        initialPage={initialPage}
        watchEnabled={watchEnabled}
      />
    );
  }
  return (
    <TextFileViewer
      filePath={filePath}
      cwd={cwd}
      sourceSessionId={sourceSessionId}
      onOpenFile={onOpenFile}
      onMentionLines={onMentionLines}
      onAtMention={onAtMention}
      renderQuote={renderQuote}
      gitRefreshKey={gitRefreshKey}
      initialDisplayMode={initialDisplayMode}
      initialState={initialState}
      initialLines={initialLines}
      onStateChange={onStateChange}
      watchEnabled={watchEnabled}
    />
  );
}

function TextFileViewer(props: Props) {
  const { filePath, cwd, sourceSessionId, onOpenFile, onMentionLines, onAtMention, renderQuote } = props;
  const {
    isDark, t, data, gitDiff, gitDiffLoading, gitDiffResolved, loading, loadingMore, setLoadingMore, error,
    requestedInitialDisplayMode, displayMode, wrapLines, watching, contentRef, markdownPreviewRef,
    attachContentBox, boxDiffLayout, autoDiffAppliedRef, defaultPreviewEligibleRef, scrollRestorePendingRef,
    targetLines, viewerStateRef, selectedLineRange, setSelectedLineRange, htmlFull, setHtmlFull, htmlFrame,
    setHtmlFrame, onOpenFileRef, updateDisplayMode, toggleWrapLines, fetchContent, draft, saving,
    saveError, draftCopied, focusEditor, startEditing, cancelEditing, saveDraft, reloadDraft, copyDraft,
    changedOnDisk,
  } = useFileContent(props);

  const editing = draft !== undefined;
  const hasGitDiff = gitDiff?.supported === true && typeof gitDiff.patch === "string";
  const isDeletedDiff = hasGitDiff && gitDiff.status === "deleted";
  // A file created or deleted whole has lines on one side only: two columns
  // would leave half the box empty and wrap every line in the other half.
  const diffOneSided = useMemo(() => hasGitDiff && isOneSidedPatch(gitDiff.patch!), [hasGitDiff, gitDiff?.patch]);
  const diffLayout: DiffLayout = diffOneSided ? "stacked" : boxDiffLayout;
  const viewerContent = data?.content ?? "";
  const sourceLines = useMemo(() => viewerContent.split("\n"), [viewerContent]);
  const {
    isBinary,
    isDelimitedTable,
    language,
    isHtml,
    isMarkdown,
    hasPreview,
    effectiveDisplayMode,
    useLightweightSource,
  } = fileSourceView({ data, filePath, displayMode, hasGitDiff, isDeletedDiff, lineCount: sourceLines.length });

  useEffect(() => {
    // HTML gets the same rendered-first treatment as markdown: a generated page
    // is usually more useful viewed than read as source. Both have a preview
    // mode already; the source tab stays one click away. A restored choice or
    // explicit mode hint always wins over this default. A CSV/TSV file opens
    // as its table, even while only its first chunk is loaded.
    if (
      defaultPreviewEligibleRef.current
      && data
      && !data.binary
      && (
        isDelimitedTable
        || (data.language === "markdown" && !data.truncated)
        || (data.language === "html" && (!data.truncated || data.size <= HTML_PREVIEW_MAX_BYTES))
      )
    ) {
      defaultPreviewEligibleRef.current = false;
      updateDisplayMode("preview");
    }
  }, [data, defaultPreviewEligibleRef, isDelimitedTable, updateDisplayMode]);

  // An HTML preview loads the page from the preview route, so its relative CSS,
  // scripts and images load as they do from disk. Each new version of the file
  // (a watch change, a reload) asks again (the server hands back the same live
  // token) and reloads the frame; a change to only a stylesheet or script does
  // not. A file the server grants no folder for (403: one only a session named)
  // or a failed request falls back to the srcDoc frame.
  const htmlPreviewActive = isHtml && effectiveDisplayMode === "preview";
  const htmlVersion = htmlPreviewActive ? fileVersion(data) : null;
  useEffect(() => {
    if (!htmlPreviewActive) {
      setHtmlFrame(null);
      return;
    }
    const controller = new AbortController();
    fetch(getFileApiUrl(filePath, "html-preview", sourceSessionId), { signal: controller.signal })
      .then(async (r) => {
        const body = await r.json().catch(() => null) as { url?: unknown } | null;
        if (!r.ok || typeof body?.url !== "string") throw new Error(`HTTP ${r.status}`);
        setHtmlFrame({ path: filePath, url: apiPath(body.url), version: htmlVersion });
      })
      .catch(() => {
        if (!controller.signal.aborted) setHtmlFrame({ path: filePath, fallback: true });
      });
    return () => controller.abort();
  }, [htmlPreviewActive, htmlVersion, filePath, sourceSessionId, setHtmlFrame]);
  const htmlFrameUrl = htmlFrame?.path === filePath ? htmlFrame.url : undefined;
  const htmlFallback = htmlFrame?.path === filePath && !!htmlFrame.fallback;

  // Large HTML: the source view loads 256 KB chunks, but a half document cannot
  // render, so the srcDoc fallback fetches the whole file once. A new `data` (watch
  // change, reload) refetches it; the previous page stays up meanwhile, so a
  // live change does not flash "Loading".
  const needsHtmlFull = htmlFallback
    && displayMode === "preview"
    && data?.language === "html"
    && data.truncated
    && data.size <= HTML_PREVIEW_MAX_BYTES;
  useEffect(() => {
    if (!needsHtmlFull) {
      setHtmlFull(null);
      return;
    }
    const controller = new AbortController();
    fetch(getFileApiUrl(filePath, "download", sourceSessionId), { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        setHtmlFull({ text: await r.text() });
      })
      .catch((e) => {
        if (!controller.signal.aborted) setHtmlFull({ error: String(e) });
      });
    return () => controller.abort();
  }, [needsHtmlFull, data, filePath, sourceSessionId, setHtmlFull]);

  useEffect(() => {
    if (gitDiffResolved && !hasGitDiff && displayMode === "diff") updateDisplayMode("source");
  }, [displayMode, gitDiffResolved, hasGitDiff, updateDisplayMode]);

  // Wait for the git request before restoring diff mode so the unresolved
  // placeholder cannot immediately demote it back to source.
  useEffect(() => {
    if (requestedInitialDisplayMode === "diff" && hasGitDiff && !autoDiffAppliedRef.current) {
      autoDiffAppliedRef.current = true;
      updateDisplayMode("diff");
    }
  }, [requestedInitialDisplayMode, hasGitDiff, updateDisplayMode, autoDiffAppliedRef]);

  const frontmatter = useMemo(
    () => (data?.language === "markdown" ? splitMarkdownMetadata(data.content) : null),
    [data],
  );

  const markdownPreviewPlugins = useLazyMarkdownPlugins(markdownPreviewRehypePlugins);
  const markdownPreview = useMemo(
    () => (frontmatter ? normalizeDisplayMath(frontmatter.body) : ""),
    [frontmatter],
  );

  // Plain text needs no Prism language; any other file loads its own once.
  const prismReady = usePrismLanguage(language, Boolean(data) && language !== "text");
  const rawHtml = data?.truncated ? htmlFull?.text : viewerContent;
  const htmlPreview = useMemo(
    () => htmlPreviewActive && htmlFallback ? injectSandboxedHtmlPolyfill(rawHtml ?? "") : "",
    [htmlPreviewActive, htmlFallback, rawHtml],
  );
  // A partly loaded HTML file previews whole, so Load more belongs to its source view.
  const showLoadMore = !!data?.truncated && !(isHtml && effectiveDisplayMode === "preview");
  // react-syntax-highlighter rebuilds every token element on each render, which
  // costs hundreds of milliseconds on large files. Cache the rendered trees so
  // unrelated re-renders (panel open/close, selection changes) reuse them as-is.
  const highlightedSource = useMemo(
    () => highlightedSourceView({ content: viewerContent, language, prismReady, isDark, wrapLines, targetLines }),
    [isDark, language, prismReady, targetLines, viewerContent, wrapLines],
  );
  const lightweightSourceLines = useMemo(
    () => useLightweightSource ? lightweightSourceRows(sourceLines, targetLines, wrapLines) : null,
    [sourceLines, targetLines, useLightweightSource, wrapLines],
  );

  useEffect(() => {
    const updateSelectedLineRange = () => {
      const root = contentRef.current;
      setSelectedLineRange((current) => {
        const next = onMentionLines && displayMode === "source" && root
          ? getSelectedSourceLineRange(root, window.getSelection())
          : null;
        // Skip no-op updates: selectionchange fires continuously while dragging,
        // and a fresh-but-equal range object would re-render the whole viewer.
        if (current === null && next === null) return current;
        if (current && next && current.startLine === next.startLine && current.endLine === next.endLine) return current;
        return next;
      });
    };

    updateSelectedLineRange();
    if (!onMentionLines || displayMode !== "source") return;

    document.addEventListener("selectionchange", updateSelectedLineRange);
    return () => document.removeEventListener("selectionchange", updateSelectedLineRange);
  }, [contentRef, data?.content, displayMode, onMentionLines, setSelectedLineRange]);

  const mentionLineRange = useCallback((lineRange: SelectedLineRange | null) => {
    if (!onMentionLines || !lineRange) return;
    onMentionLines(
      getRelativeFilePath(filePath, cwd),
      lineRange.startLine,
      lineRange.endLine,
    );
  }, [cwd, filePath, onMentionLines]);

  useEffect(() => {
    if (!onMentionLines || displayMode !== "source") return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.key.toLowerCase() !== "i" || (!event.metaKey && !event.ctrlKey) || event.altKey || event.shiftKey) return;

      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, [contenteditable='true']")) return;

      const root = contentRef.current;
      const lineRange = root ? getSelectedSourceLineRange(root, window.getSelection()) : null;
      if (!lineRange) return;

      event.preventDefault();
      mentionLineRange(lineRange);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [contentRef, displayMode, mentionLineRange, onMentionLines]);

  // Picking an element in the HTML preview (apps/server/src/http/html-preview-pick.ts). A page
  // the preview route served carries the picker and answers the frame's
  // hello; the srcDoc fallback and a page too large to tag never do, and get
  // no button. A pick becomes the mention a Source view selection inserts,
  // naming the page the frame shows now. One pick ends picking, Shift keeps it.
  const htmlFrameRef = useRef<HTMLIFrameElement | null>(null);
  const [htmlPickReady, setHtmlPickReady] = useState(false);
  const [htmlPicking, setHtmlPicking] = useState(false);
  const htmlPickAvailable = !!onMentionLines && !!htmlFrameUrl && htmlPickReady && !editing;
  useEffect(() => {
    if (!htmlPickAvailable) setHtmlPicking(false);
  }, [htmlPickAvailable]);
  useEffect(() => {
    if (!htmlFrameUrl) setHtmlPickReady(false);
  }, [htmlFrameUrl]);
  useEffect(() => {
    if (!htmlPickReady) return;
    htmlFrameRef.current?.contentWindow?.postMessage({ type: PICK_SET, on: htmlPicking }, "*");
  }, [htmlPickReady, htmlPicking]);
  const handleHtmlFrameLoad = useCallback(() => {
    setHtmlPickReady(false);
    htmlFrameRef.current?.contentWindow?.postMessage({ type: PICK_HELLO }, "*");
  }, []);
  useEffect(() => {
    if (!htmlFrameUrl) return;
    const handleMessage = (event: MessageEvent) => {
      if (!htmlFrameRef.current || event.source !== htmlFrameRef.current.contentWindow) return;
      const message = event.data as { type?: unknown; lines?: unknown; page?: unknown; keep?: unknown } | null;
      if (!message || typeof message !== "object") return;
      if (message.type === PICK_READY) {
        setHtmlPickReady(true);
      } else if (message.type === PICK_CANCEL) {
        setHtmlPicking(false);
      } else if (message.type === PICK_DONE && htmlPicking) {
        const page = pickedMentionPath(filePath, htmlFrameUrl, message.page, cwd);
        if (page === null) return;
        const lines = parsePickedLines(message.lines);
        if (lines) onMentionLines?.(page, lines.startLine, lines.endLine);
        else onAtMention?.(page, false);
        if (message.keep !== true) setHtmlPicking(false);
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [cwd, filePath, htmlFrameUrl, htmlPicking, onAtMention, onMentionLines]);
  useEffect(() => {
    if (!htmlPicking) return;
    // Ahead of the global Escape, which would stop the run.
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setHtmlPicking(false);
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [htmlPicking]);

  useEffect(() => {
    if (!scrollRestorePendingRef.current || loading) return;
    if (error && !isDeletedDiff) return;
    if (requestedInitialDisplayMode === "diff" && !gitDiffResolved) return;
    if (requestedInitialDisplayMode === "diff" && hasGitDiff && displayMode !== "diff") return;

    const content = contentRef.current;
    if (!content) return;

    // A link's lines take the place of the saved scroll. A line not loaded yet
    // waits for the chunks the effect below fetches; one past the end of the
    // file opens at the top.
    if (targetLines && effectiveDisplayMode === "source" && !isBinary) {
      if (scrollToSourceLines(content, targetLines)) {
        scrollRestorePendingRef.current = false;
        return;
      }
      if (data?.truncated) return;
    }

    content.scrollTop = viewerStateRef.current.scrollTop;
    content.scrollLeft = viewerStateRef.current.scrollLeft;
    scrollRestorePendingRef.current = false;
  }, [contentRef, data?.content, data?.truncated, displayMode, effectiveDisplayMode, error, gitDiffResolved, hasGitDiff, isBinary, isDeletedDiff, loading, requestedInitialDisplayMode, scrollRestorePendingRef, targetLines, viewerStateRef]);

  // Load more by itself until a link's first line is loaded whole. A chunk
  // that failed stops it: each failure ends `loadingMore`, which would fire
  // this again with the same offset, hundreds of requests a second.
  const targetLineLoaded = !targetLines || !data?.truncated || sourceLines.length > targetLines.start;
  useEffect(() => {
    if (targetLineLoaded || error || !scrollRestorePendingRef.current || loadingMore || !data?.truncated) return;
    setLoadingMore(true);
    void fetchContent(filePath, data.nextOffset).finally(() => setLoadingMore(false));
  }, [data, error, fetchContent, filePath, loadingMore, scrollRestorePendingRef, setLoadingMore, targetLineLoaded]);

  // One renderer set per file: a new object each render would remount every
  // block of the preview (a rendered diagram back to its source) whenever
  // the shell re-renders, since onOpenFile is a new function each time.
  const hasOpenFile = !!onOpenFile;
  const markdownComponents = useMemo<Components>(() => {
    const markdownDirectory = getFileDirectory(filePath);
    return {
      code({ className, children, ...props }) {
        const lang = className?.replace("language-", "").toLowerCase() ?? "";
        const raw = String(children);
        const isBlock = className?.includes("language-") || raw.includes("\n");
        if (isBlock) {
          if (lang === "mermaid") {
            return <MermaidBlock code={raw.replace(/\n$/, "")} defaultPreview />;
          }
          if (isPlantUmlLang(lang)) {
            return <PlantUmlBlock code={raw.replace(/\n$/, "")} lang={lang} />;
          }
          return <CodeBlock code={raw.replace(/\n$/, "")} lang={lang} />;
        }
        return (
          <code className={className} {...props}>
            {children}
          </code>
        );
      },
      pre({ children }) {
        // Render the code block directly — CodeBlock provides its own wrapping.
        // For non-mermaid blocks, pass through to default pre rendering.
        return <>{children}</>;
      },
      a({ href, children, ...props }) {
        delete props.node;
        const linkedFile = hasOpenFile
          ? resolveLocalFileLink(href, markdownDirectory, cwd ?? markdownDirectory)
          : null;
        if (!linkedFile || !hasOpenFile) {
          // Like chat links: a web or app link must not replace Pi Web.
          return isExternalMarkdownHref(href)
            ? <a href={href} {...props} target="_blank" rel="noopener noreferrer">{children}</a>
            : <a href={href} {...props} onClick={jumpToMarkdownFragment}>{children}</a>;
        }

        const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
          if (!shouldOpenLocalFileInApp(event)) return;
          event.preventDefault();
          onOpenFileRef.current?.(linkedFile.path, linkedFile.target);
        };

        return <a href={href} {...props} onClick={handleClick}>{children}</a>;
      },
      img({ src, alt, ...props }) {
        delete props.node;
        const imagePath = typeof src === "string"
          ? resolveLocalFileHref(src, markdownDirectory, cwd ?? markdownDirectory)
          : null;
        const imageSrc = imagePath
          ? apiPath(getFileApiUrl(imagePath, "read", sourceSessionId))
          : src;
        // Dynamic local paths are served directly by the file API.
        return <img src={imageSrc} alt={alt ?? ""} loading="lazy" {...props} />;
      },
    };
  }, [cwd, filePath, hasOpenFile, onOpenFileRef, sourceSessionId]);

  if (loading || (requestedInitialDisplayMode === "diff" && gitDiffLoading && !data)) {
    return <PanelState tone="loading">{t("i18n.loading")}</PanelState>;
  }

  if (error && !isDeletedDiff && !editing) {
    return <PanelState tone="error">{error}</PanelState>;
  }

  if (!data && !isDeletedDiff && !editing) return null;

  const content = viewerContent;
  const lines = sourceLines;
  const displayModes: DisplayMode[] = isDeletedDiff
    ? ["diff"]
    : [
        "source",
        ...(hasPreview ? ["preview" as const] : []),
        ...(isMarkdown && hasPreview ? ["split" as const] : []),
        ...(hasGitDiff ? ["diff" as const] : []),
      ];
  const metadata = isDeletedDiff
    ? t("files.deleted")
    : !data
      ? language
      : isBinary
        ? `${t("files.binary")} · ${formatSize(data.size)}`
        : `${language} · ${lines.length} lines · ${formatSize(data.size)}`;
  const draftDirty = isFileDraftDirty(draft);

  return (
    <div className="file-viewer-shell relative flex h-full min-w-0 flex-col overflow-hidden">
      <FileViewerToolbar
        filePath={filePath}
        cwd={cwd}
        sourceSessionId={sourceSessionId}
        metadata={metadata}
        watching={isDeletedDiff ? null : watching}
        modes={editing ? undefined : { options: displayModes, value: effectiveDisplayMode, onValueChange: updateDisplayMode }}
      >
        {editing && (
          <>
            <Button variant="ghost" size="sm" onClick={cancelEditing}>
              {t("files.cancelEdit")}
            </Button>
            <Button
              variant={draftDirty && !changedOnDisk ? "default" : "secondary"}
              size="sm"
              onClick={() => void saveDraft()}
              disabled={saving || changedOnDisk}
              title={changedOnDisk ? t("files.changedOnDisk") : undefined}
            >
              {saving ? t("files.saving") : t("files.save")}
            </Button>
          </>
        )}
        {!editing && !isBinary && !isDeletedDiff && data?.edit && (
          <IconButton
            onClick={startEditing}
            aria-disabled={!data.edit.editable}
            title={data.edit.editable ? t("files.edit") : t(NOT_EDITABLE_KEYS[data.edit.reason])}
            aria-label={t("files.edit")}
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          >
            <PencilIcon size={14} />
          </IconButton>
        )}
        {htmlPickAvailable && (
          <IconButton
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => setHtmlPicking((current) => !current)}
            title={t("files.pickElement")}
            aria-label={t("files.pickElement")}
            aria-pressed={htmlPicking}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7" />
              <path d="m13 13 8 3-3.5 1.5L16 21Z" />
            </svg>
          </IconButton>
        )}
        {(onAtMention || onMentionLines) && !editing && (
          <IconButton
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => {
              if (selectedLineRange && onMentionLines) mentionLineRange(selectedLineRange);
              else onAtMention?.(getRelativeFilePath(filePath, cwd), false);
            }}
            title={selectedLineRange && onMentionLines
              ? `${t("i18n.mentionSelectedLines")} (L${selectedLineRange.startLine}${selectedLineRange.startLine !== selectedLineRange.endLine ? `-L${selectedLineRange.endLine}` : ""})`
              : t("files.insertPath")}
            aria-label={t("files.mention")}
          >
            <MentionIcon size={14} />
          </IconButton>
        )}
        {/* Split diffs always wrap. */}
        {(editing || effectiveDisplayMode === "source" || effectiveDisplayMode === "split" || (effectiveDisplayMode === "diff" && diffLayout === "stacked")) && !isBinary && (
          <IconButton
            onClick={toggleWrapLines}
            title={wrapLines ? t("i18n.disableWrap") : t("i18n.enableWrap")}
            aria-label={wrapLines ? t("i18n.disableWrap") : t("i18n.enableWrap")}
            aria-pressed={wrapLines}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 6h18" />
              <path d="M3 12h15a3 3 0 1 1 0 6h-4" />
              <path d="m16 16-2 2 2 2" />
              <path d="M3 18h7" />
            </svg>
          </IconButton>
        )}
      </FileViewerToolbar>

      {showLoadMore && data?.truncated && (
        <div className="absolute right-3 bottom-3 z-2 flex max-w-[calc(100%-24px)] items-center gap-2 rounded-md border border-border bg-popover p-1 pl-2 text-[11px] text-muted-foreground shadow-md">
          <span className="tabular-nums">{formatSize(data.nextOffset)} / {formatSize(data.size)}</span>
          <Button
            variant="secondary"
            size="xs"
            disabled={loadingMore}
            onClick={() => {
              setLoadingMore(true);
              void fetchContent(filePath, data.nextOffset).finally(() => setLoadingMore(false));
            }}
          >
            {loadingMore ? t("i18n.loading") : t("i18n.loadMore")}
          </Button>
        </div>
      )}

      {/* Content area */}
      <div
        ref={attachContentBox}
        className="file-viewer-content"
        onScroll={(event) => {
          viewerStateRef.current.scrollTop = event.currentTarget.scrollTop;
          viewerStateRef.current.scrollLeft = event.currentTarget.scrollLeft;
        }}
        style={editing || (isMarkdown && effectiveDisplayMode === "split")
          ? { flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden", background: "var(--bg)" }
          : { flex: 1, overflow: "auto", background: "var(--bg)", paddingBottom: showLoadMore ? 48 : undefined }}
      >
        {editing ? (
          <>
            {(changedOnDisk || saveError) && (
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-secondary px-3 py-1.5 text-xs text-warning wrap-anywhere" role="status">
                <span>{changedOnDisk ? t("files.changedOnDisk") : t("files.saveFailed", { error: saveError ?? "" })}</span>
                {changedOnDisk && (
                  <div className="ml-auto flex flex-wrap gap-1">
                    <Button variant="outline" size="sm" onClick={() => void reloadDraft()}>
                      {t("files.reloadFromDisk")}
                    </Button>
                    <Button variant="outline" size="sm" onClick={copyDraft}>
                      {draftCopied ? t("files.copied") : t("files.copyText")}
                    </Button>
                  </div>
                )}
              </div>
            )}
            <FileTextEditor
              filePath={filePath}
              draft={draft}
              label={getFileName(filePath)}
              wrapLines={wrapLines}
              focusOnMount={focusEditor}
              onSave={() => { if (!changedOnDisk) void saveDraft(); }}
            />
          </>
        ) : effectiveDisplayMode === "diff" && hasGitDiff ? (
          <MemoizedDiffView
            patch={gitDiff.patch!}
            wrapLines={wrapLines}
            language={language}
            prismReady={prismReady}
            isDark={isDark}
            layout={diffLayout}
          />
        ) : htmlPreviewActive && htmlFrameUrl ? (
          <iframe
            key={`${htmlFrameUrl}|${htmlFrame?.version ?? ""}`}
            ref={htmlFrameRef}
            onLoad={handleHtmlFrameLoad}
            src={htmlFrameUrl}
            sandbox={HTML_PREVIEW_SANDBOX}
            style={{ width: "100%", height: "100%", border: "none", background: "var(--bg)" }}
            title={t("i18n.htmlPreview")}
          />
        ) : htmlPreviewActive && !htmlFallback ? (
          <PanelState tone="loading">{t("i18n.loading")}</PanelState>
        ) : isHtml && effectiveDisplayMode === "preview" && data?.truncated && !htmlFull?.text ? (
          <PanelState tone={htmlFull?.error ? "error" : "loading"}>{htmlFull?.error ?? t("i18n.loading")}</PanelState>
        ) : isHtml && effectiveDisplayMode === "preview" ? (
          <iframe
            srcDoc={htmlPreview}
            sandbox={HTML_PREVIEW_SANDBOX}
            style={{ width: "100%", height: "100%", border: "none", background: "var(--bg)" }}
             title={t("i18n.htmlPreview")}
          />
        ) : isMarkdown && effectiveDisplayMode === "split" ? (
          <div className="file-viewer-split">
            <div className="file-viewer-split-pane is-source">
              {useLightweightSource ? (
                <div
                  className="file-source-view is-lightweight"
                  style={{
                    width: wrapLines ? "100%" : "max-content",
                    minWidth: "100%",
                    minHeight: "100%",
                    background: "var(--bg)",
                    ...FILE_CODE_STYLE,
                  }}
                >
                  {lightweightSourceLines}
                </div>
              ) : (
                highlightedSource
              )}
            </div>
            <div className="file-viewer-split-pane is-preview">
              <div
                ref={markdownPreviewRef}
                className="markdown-body markdown-file-preview"
                style={{ padding: "24px 28px" }}
              >
                {frontmatter?.data && <FrontmatterCard data={frontmatter.data} />}
                <ReactMarkdown
                  remarkPlugins={markdownPreviewRemarkPlugins}
                  rehypePlugins={markdownPreviewPlugins}
                  urlTransform={onOpenFile ? markdownUrlTransform : markdownAppUrlTransform}
                  components={markdownComponents}
                >
                  {markdownPreview}
                </ReactMarkdown>
              </div>
              {renderQuote?.(markdownPreviewRef, getRelativeFilePath(filePath, cwd))}
            </div>
          </div>
        ) : isMarkdown && effectiveDisplayMode === "preview" ? (
          <>
          <div
            ref={markdownPreviewRef}
            className="markdown-body markdown-file-preview"
            style={{ padding: "24px 32px" }}
          >
            {frontmatter?.data && <FrontmatterCard data={frontmatter.data} />}
            <ReactMarkdown
              remarkPlugins={markdownPreviewRemarkPlugins}
              rehypePlugins={markdownPreviewPlugins}
              urlTransform={onOpenFile ? markdownUrlTransform : markdownAppUrlTransform}
              components={markdownComponents}
            >
              {markdownPreview}
            </ReactMarkdown>
          </div>
          {renderQuote?.(markdownPreviewRef, getRelativeFilePath(filePath, cwd))}
          </>
        ) : isDelimitedTable && effectiveDisplayMode === "preview" ? (
          <DelimitedTable
            content={content}
            filePath={filePath}
            complete={!data?.truncated}
            scrollRef={contentRef}
          />
        ) : isBinary ? (
          // Decoded bytes are noise; opening a file never downloads it on its own (#1401).
          <PanelState className="h-full items-center justify-center text-center">
            {t("files.binaryNoPreview")}
            <FileDownload filePath={filePath} sourceSessionId={sourceSessionId} />
          </PanelState>
        ) : useLightweightSource ? (
          <div
            className="file-source-view is-lightweight"
            style={{
              width: wrapLines ? "100%" : "max-content",
              minWidth: "100%",
              minHeight: "100%",
              background: "var(--bg)",
              ...FILE_CODE_STYLE,
            }}
          >
            {lightweightSourceLines}
          </div>
        ) : (
          highlightedSource
        )}
      </div>
    </div>
  );
}

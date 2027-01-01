"use client";

import { apiFetch as fetch, openEvents, apiPath } from "@pi-web-desktop/component-sdk/client";
import { memo, useEffect, useLayoutEffect, useState, useRef, useCallback, useMemo, type MouseEvent } from "react";
import type { SyntaxHighlighterProps } from "react-syntax-highlighter";
import SyntaxHighlighter from "react-syntax-highlighter/dist/esm/prism-light";
import renderSyntaxNode from "react-syntax-highlighter/dist/esm/create-element";
import { fileViewerPrismTheme } from "@/lib/prism-theme";
import ReactMarkdown, { type Components } from "react-markdown";
import { useTheme } from "@/hooks/useTheme";
import { usePrismLanguage } from "@/hooks/usePrismLanguages";
import { HTML_PREVIEW_MAX_BYTES } from "@/lib/file-types";
import { getFileDirectory, getFileName, getRelativeFilePath } from "@/lib/file-paths";
import { fileVersion, fileVersionChanged } from "@/lib/file-version";
import { injectSandboxedHtmlPolyfill } from "@/lib/html-sandbox-polyfill";
import { HTML_PREVIEW_SANDBOX } from "@/lib/html-preview-sandbox";
import {
  parsePickedLines,
  PICK_CANCEL,
  PICK_DONE,
  PICK_HELLO,
  PICK_READY,
  PICK_SET,
  pickedMentionPath,
} from "@/lib/html-preview-pick-client";
import { HIDDEN_PAGE_GRACE_MS, usePageHiddenFor } from "@/hooks/usePageHidden";
import { trackEventSource } from "@/lib/page-debug";
import { getFileApiUrl, useWatchRecovery } from "@/hooks/useFileWatch";
import { resolveLocalFileHref, resolveLocalFileLink, shouldOpenLocalFileInApp, type FileLineRange, type FileLinkTarget } from "@/lib/file-links";
import { splitMarkdownMetadata } from "@/lib/frontmatter";
import { isExternalMarkdownHref, jumpToMarkdownFragment, markdownAppUrlTransform, markdownPreviewRehypePlugins, markdownPreviewRemarkPlugins, markdownUrlTransform, normalizeDisplayMath } from "@/lib/markdown";
import { CodeBlock, MermaidBlock } from "../chat/MermaidBlock";
import { PlantUmlBlock } from "../chat/PlantUmlBlock";
import { isPlantUmlLang } from "@/lib/plantuml";
import { DelimitedTable } from "./DelimitedTable";
import { FrontmatterCard } from "./FrontmatterCard";
import { FileTextEditor } from "./FileTextEditor";
import { HighlightedText } from "../chat/HighlightedText";
import { copyText } from "@/lib/clipboard";
import {
  endFileDraft,
  getFileDraft,
  getFileDraftRevision,
  fileDraftAfterSave,
  isFileDraftDirty,
  markFileDraftConflict,
  rebaseFileDraft,
  startFileDraft,
  useFileDraft,
} from "@/lib/file-drafts";
import { saveTextFile } from "@/lib/file-manage-client";
import type { TextEditBlockReason, TextEditInfo } from "@pi-web-desktop/contracts/file-types";
import type { MessageKey } from "@/lib/i18n/types";
import { editableText } from "@/lib/text-editor";
import { Button, IconButton, PanelState } from "@pi-web-desktop/ui/ui";
import { FileMediaViewer, mediaPreviewKind } from "./FileMediaViewer";
import { FileDownload, FileViewerToolbar, formatSize } from "./FileViewerToolbar";
import { MentionIcon, PencilIcon } from "@pi-web-desktop/ui/SidebarIcons";
import { QuoteSelectionPopover, type QuoteSelectionPopoverProps } from "../chat/QuoteSelectionPopover";
import { diffGapLabel, isOneSidedPatch, parseUnifiedPatch, unifiedDiffLines, type SplitDiffCell, type SplitDiffCellType, type SplitDiffGap, type SplitDiffRow, type UnifiedDiffLine } from "@/lib/patch";
import type { GitFileDiffResponse } from "@/lib/git-types";
import { useI18n } from "@/hooks/useI18n";
import { useLazyMarkdownPlugins } from "@/hooks/useLazyMarkdownPlugins";
import {
  resolveInitialFileDisplayMode,
  resolveInitialWrapLines,
  type FileViewerDisplayMode as DisplayMode,
  type FileViewerState,
} from "@/lib/file-viewer-state";

import {
  FILE_CODE_STYLE,
  FILE_LINE_NUMBER_STYLE,
  FILE_PINNED_LINE_NUMBER_STYLE,
  SOURCE_HIGHLIGHT_MAX_LINES,
  SPLIT_DIFF_MIN_WIDTH,
  fileSourceView,
  sourceLineClassName,
} from "@/lib/file-viewer-source";

export type { FileViewerState } from "@/lib/file-viewer-state";

interface Props {
  filePath: string;
  cwd?: string;
  sourceSessionId?: string | null;
  onOpenFile?: (filePath: string, target?: FileLinkTarget) => void;
  onMentionLines?: (relativePath: string, startLine: number, endLine: number) => void;
  /** Insert this file's relative path into the chat input (a mention). */
  onAtMention?: (relativePath: string, isDir: boolean) => void;
  /** Quote text selected in the Markdown preview; absent while the setting is off or the tab is not shown. */
  quoteActions?: Omit<QuoteSelectionPopoverProps, "rootRef" | "filePath">;
  gitRefreshKey?: number;
  initialDisplayMode?: DisplayMode;
  /** PDF page to open on first render (`#page=N` from a markdown link). */
  initialPage?: number;
  /** Source lines to show and mark on first render (`:42`, `:10-20` from a link). */
  initialLines?: FileLineRange;
  initialState?: FileViewerState;
  onStateChange?: (state: FileViewerState) => void;
  watchEnabled?: boolean;
}

interface FileData {
  content: string;
  language: string;
  size: number;
  nextOffset: number;
  truncated: boolean;
  // A NUL in the first bytes (core/src/files/text-preview.ts): no text view, only the download.
  binary?: boolean;
  // A first chunk's answer to whether the file can be edited here (ADR 0009).
  edit?: TextEditInfo;
}

const NOT_EDITABLE_KEYS: Record<TextEditBlockReason, MessageKey> = {
  size: "files.notEditableSize",
  encoding: "files.notEditableEncoding",
  lineEndings: "files.notEditableLineEndings",
  access: "files.notEditableAccess",
};

type SourceCodeRendererProps = Parameters<NonNullable<SyntaxHighlighterProps["renderer"]>>[0] & {
  wrapLines: boolean;
  targetLines?: FileLineRange;
};

/**
 * Scroll the viewer's own box to a link's lines: a range that fits is centred,
 * a longer one starts a line below the top. Never `scrollIntoView()`, which
 * also scrolls the panel's `overflow: hidden` ancestors. False while the first
 * line is not rendered (not loaded yet, or past the end of the file).
 */
function scrollToSourceLines(content: HTMLElement, lines: FileLineRange): boolean {
  const row = (line: number) => content.querySelector<HTMLElement>(`.file-source-line[data-line-number="${line}"]`);
  const first = row(lines.start);
  if (!first) return false;
  const last = row(lines.end) ?? first;
  const box = content.getBoundingClientRect();
  const top = first.getBoundingClientRect().top - box.top + content.scrollTop;
  const height = last.getBoundingClientRect().bottom - box.top + content.scrollTop - top;
  const room = content.clientHeight;
  content.scrollTop = Math.max(0, height <= room ? top - (room - height) / 2 : top - first.offsetHeight);
  content.scrollLeft = 0;
  return true;
}

interface SelectedLineRange {
  startLine: number;
  endLine: number;
}

function closestSourceLine(node: Node): HTMLElement | null {
  const element = node.nodeType === Node.ELEMENT_NODE
    ? node as Element
    : node.parentElement;
  return element?.closest<HTMLElement>(".file-source-line[data-line-number]") ?? null;
}

function getSelectedSourceLineRange(root: HTMLElement, selection: Selection | null): SelectedLineRange | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;

  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;

  let startElement = closestSourceLine(range.startContainer);
  let endElement = closestSourceLine(range.endContainer);
  if (!startElement || !endElement || !root.contains(startElement) || !root.contains(endElement)) return null;

  let startLine = Number(startElement.dataset.lineNumber);
  let endLine = Number(endElement.dataset.lineNumber);
  if (!Number.isInteger(startLine) || !Number.isInteger(endLine)) return null;

  if (startLine < endLine) {
    // Browser ranges can start at the end of the preceding line or end at the
    // start of the following line. Exclude either boundary line when none of
    // its source text is actually selected.
    const startContent = startElement.querySelector<HTMLElement>(".file-source-line-content");
    if (startContent?.contains(range.startContainer)) {
      const selectedSuffix = document.createRange();
      selectedSuffix.selectNodeContents(startContent);
      selectedSuffix.setStart(range.startContainer, range.startOffset);
      if (selectedSuffix.toString().length === 0) {
        const nextLine = startElement.nextElementSibling;
        if (nextLine instanceof HTMLElement && nextLine.matches(".file-source-line[data-line-number]")) {
          startElement = nextLine;
          startLine = Number(startElement.dataset.lineNumber);
        }
      }
    }

    const endContent = endElement.querySelector<HTMLElement>(".file-source-line-content");
    if (endContent?.contains(range.endContainer)) {
      const selectedPrefix = document.createRange();
      selectedPrefix.selectNodeContents(endContent);
      selectedPrefix.setEnd(range.endContainer, range.endOffset);
      if (selectedPrefix.toString().length === 0) {
        const previousLine = endElement.previousElementSibling;
        if (previousLine instanceof HTMLElement && previousLine.matches(".file-source-line[data-line-number]")) {
          endElement = previousLine;
          endLine = Number(endElement.dataset.lineNumber);
        }
      }
    }
  }

  if (startLine > endLine) return null;
  return { startLine, endLine };
}

function SourceCodeRenderer({ rows, stylesheet, useInlineStyles, wrapLines, targetLines }: SourceCodeRendererProps) {
  return rows.map((row, lineIndex) => {
    const children = row.children ?? [];
    const firstChildClasses = children[0]?.properties?.className;
    const hasLineNumber = Array.isArray(firstChildClasses)
      && firstChildClasses.includes("react-syntax-highlighter-line-number");
    const lineNumberNode = hasLineNumber ? children[0] : null;
    const contentNodes = hasLineNumber ? children.slice(1) : children;

    return (
      <span
        className={sourceLineClassName(lineIndex + 1, targetLines)}
        data-line-number={lineIndex + 1}
        key={`source-line-${lineIndex}`}
        style={{ display: "flex", minWidth: "100%" }}
      >
        {lineNumberNode && renderSyntaxNode({
          node: lineNumberNode,
          stylesheet,
          useInlineStyles,
          key: `source-line-number-${lineIndex}`,
        })}
        <span
          className="file-source-line-content"
          style={{
            flex: "1 1 auto",
            minWidth: 0,
            overflowWrap: wrapLines ? "anywhere" : "normal",
            whiteSpace: wrapLines ? "pre-wrap" : "pre",
          }}
        >
          {contentNodes.map((node, tokenIndex) => renderSyntaxNode({
            node,
            stylesheet,
            useInlineStyles,
            key: `source-token-${lineIndex}-${tokenIndex}`,
          }))}
        </span>
      </span>
    );
  });
}

/** The highlighted source view of a file of at most SOURCE_HIGHLIGHT_MAX_LINES lines. */
export function highlightedSourceView({ content, language, prismReady, isDark, wrapLines, targetLines }: {
  content: string;
  language: string;
  prismReady: boolean;
  isDark: boolean;
  wrapLines: boolean;
  targetLines: FileLineRange | undefined;
}) {
  return (
    <SyntaxHighlighter
      className={wrapLines ? "file-source-view is-wrapped" : "file-source-view"}
      language={language === "text" || !prismReady ? "plaintext" : language}
      style={fileViewerPrismTheme(isDark)}
      showLineNumbers
      lineNumberStyle={{
        ...FILE_PINNED_LINE_NUMBER_STYLE,
      }}
      customStyle={{
        margin: 0,
        padding: 0,
        border: 0,
        backgroundColor: "var(--bg)",
        ...FILE_CODE_STYLE,
        width: wrapLines ? "100%" : "max-content",
        minWidth: "100%",
        minHeight: "100%",
        overflow: "visible",
      }}
      codeTagProps={{
        style: {
          fontFamily: "var(--font-mono)",
          fontWeight: "var(--font-mono-weight)",
          fontSize: "inherit",
          lineHeight: "inherit",
          overflowWrap: wrapLines ? "anywhere" : "normal",
        },
      }}
      renderer={(rendererProps) => (
        <SourceCodeRenderer {...rendererProps} wrapLines={wrapLines} targetLines={targetLines} />
      )}
      wrapLongLines={wrapLines}
    >
      {content}
    </SyntaxHighlighter>
  );
}

/** The plain source rows of a file longer than SOURCE_HIGHLIGHT_MAX_LINES: numbered, never highlighted. */
export function lightweightSourceRows(sourceLines: string[], targetLines: FileLineRange | undefined, wrapLines: boolean) {
  return sourceLines.map((line, lineIndex) => (
    <span
      className={sourceLineClassName(lineIndex + 1, targetLines)}
      data-line-number={lineIndex + 1}
      key={`source-line-${lineIndex}`}
      style={{ display: "flex", minWidth: "100%" }}
    >
      <span aria-hidden="true" style={FILE_LINE_NUMBER_STYLE}>
        {lineIndex + 1}
      </span>
      <span
        className="file-source-line-content"
        style={{
          flex: "1 1 auto",
          minWidth: 0,
          overflowWrap: wrapLines ? "anywhere" : "normal",
          whiteSpace: wrapLines ? "pre-wrap" : "pre",
        }}
      >
        {line}
      </span>
    </span>
  ));
}

// The same rows the tool card's split diff parses, in one column; see `unifiedDiffLines()`.
type DiffLine = UnifiedDiffLine;

// Unchanged lines the patch leaves out between two hunks.
type DiffGap = SplitDiffGap;

function diffLines(patch: string): Array<DiffLine | DiffGap> {
  const files = parseUnifiedPatch(patch);
  if (!files) return [];
  return files.flatMap(unifiedDiffLines);
}

/** Two code columns side by side, or one column; the chat's patch cards take the same two. */
type DiffLayout = "split" | "stacked";

/**
 * The diff layout the viewer's own box has room for. Its width, not the
 * window's: a desktop window can hold a file panel as narrow as a phone.
 */
function useDiffLayout(box: HTMLElement | null): DiffLayout {
  const [layout, setLayout] = useState<DiffLayout>("stacked");
  useLayoutEffect(() => {
    if (!box) return;
    const update = () => {
      // A hidden kept-alive tab reports 0 width; keep its last layout so
      // hiding and showing it again re-renders nothing.
      if (box.clientWidth === 0) return;
      setLayout(box.clientWidth >= SPLIT_DIFF_MIN_WIDTH ? "split" : "stacked");
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(box);
    return () => observer.disconnect();
  }, [box]);
  return layout;
}

// A row of the two-column diff: the old line beside the new one. Hunk headers
// carry no file content and are dropped, as in the one-column view.
type DiffRow = Extract<SplitDiffRow, { type: "line" }>;

function diffRows(patch: string): Array<DiffRow | DiffGap> {
  const files = parseUnifiedPatch(patch);
  if (!files) return [];
  return files.flatMap((file) => file.rows.filter((row): row is DiffRow | DiffGap => row.type !== "hunk"));
}

type DiffSegment<T> = { hidden: true; count: number | null } | { hidden: false; items: T[] };

// Show DIFF_CONTEXT lines around each change and fold the rest. Folded lines
// and the lines the patch leaves out between hunks share one marker; its count
// is unknown when a gap's is.
const DIFF_CONTEXT = 3;

function collapseDiff<T extends { type: string }>(
  diff: Array<T | DiffGap>,
  isChange: (item: T) => boolean,
): { segments: DiffSegment<T>[]; shown: number } {
  const isGap = (item: T | DiffGap): item is DiffGap => item.type === "gap";
  const visible = new Set<number>();
  diff.forEach((item, index) => {
    if (isGap(item) || !isChange(item)) return;
    for (let j = Math.max(0, index - DIFF_CONTEXT); j <= Math.min(diff.length - 1, index + DIFF_CONTEXT); j++) {
      visible.add(j);
    }
  });
  const isShown = (j: number) => !isGap(diff[j]) && visible.has(j);
  const segments: DiffSegment<T>[] = [];
  let shown = 0;
  let i = 0;
  while (i < diff.length) {
    if (isShown(i)) {
      const items: T[] = [];
      while (i < diff.length && isShown(i)) {
        const item = diff[i];
        if (!isGap(item)) items.push(item);
        i++;
      }
      shown += items.length;
      segments.push({ hidden: false, items });
    } else {
      let count: number | null = 0;
      while (i < diff.length && !isShown(i)) {
        const item = diff[i];
        const skipped = isGap(item) ? item.count : 1;
        count = count === null || skipped === null ? null : count + skipped;
        i++;
      }
      segments.push({ hidden: true, count });
    }
  }
  return { segments, shown };
}

const DIFF_ADDED_BACKGROUND = "var(--diff-added-bg)";
const DIFF_REMOVED_BACKGROUND = "var(--diff-removed-bg)";

function diffChangeBackground(type: SplitDiffCellType): string {
  return type === "added"
    ? DIFF_ADDED_BACKGROUND
    : type === "removed"
    ? DIFF_REMOVED_BACKGROUND
    : type === "empty"
    ? "var(--bg-subtle)"
    : "transparent";
}

function diffChangeBorder(type: SplitDiffCellType): string {
  return type === "added"
    ? "3px solid var(--success)"
    : type === "removed"
    ? "3px solid var(--danger)"
    : "3px solid transparent";
}

function DiffGapMarker({ count }: { count: number | null }) {
  const { t } = useI18n();
  return (
    <div
      style={{
        gridColumn: "1 / -1",
        padding: "2px 16px",
        color: "var(--text-dim)",
        background: "var(--bg-panel)",
        fontFamily: "var(--font-mono)",
        fontSize: "calc(11px + var(--ui-font-size-offset, 0px))",
        borderTop: "1px solid var(--border)",
        borderBottom: "1px solid var(--border)",
      }}
    >
      {count === null ? "⋯" : `⋯ ${diffGapLabel(count, t)}`}
    </div>
  );
}

export function DiffView({
  patch,
  wrapLines,
  language = "text",
  prismReady = false,
  isDark = false,
  layout = "stacked",
}: {
  patch: string;
  wrapLines: boolean;
  language?: string;
  prismReady?: boolean;
  isDark?: boolean;
  layout?: DiffLayout;
}) {
  const { t } = useI18n();
  if (layout === "split") {
    return <SplitDiffView patch={patch} language={language} prismReady={prismReady} isDark={isDark} />;
  }
  const diff = diffLines(patch);

  const isChange = (l: DiffLine) => l.type === "added" || l.type === "removed";
  const hasChanges = diff.some((l) => l.type !== "gap" && isChange(l));
  if (!hasChanges) {
    return (
      <div style={{ padding: "12px 16px", fontSize: 12, color: "var(--text-dim)", fontFamily: "var(--font-mono)" }}>
        {t("i18n.noChanges")}
      </div>
    );
  }

  const { segments, shown } = collapseDiff(diff, isChange);
  const lineNumberStyle = shown <= SOURCE_HIGHLIGHT_MAX_LINES
    ? FILE_PINNED_LINE_NUMBER_STYLE
    : FILE_LINE_NUMBER_STYLE;
  // Highlight code tokens on every visible line once Prism languages are loaded,
  // but fall back to plain text for oversized diffs (same ceiling as the source
  // view, where react-syntax-highlighter is replaced by a row renderer).
  const highlight = language !== "text" && prismReady && shown <= SOURCE_HIGHLIGHT_MAX_LINES;

  return (
    <div
      className="file-diff-view"
      style={{
        width: wrapLines ? "100%" : "max-content",
        minWidth: "100%",
        ...FILE_CODE_STYLE,
      }}
    >
      {segments.map((seg, si) => {
        if (seg.hidden) return <DiffGapMarker key={si} count={seg.count} />;
        const lines = seg.items.map((line, li) => {
          const prefix =
            line.type === "added" ? "+" : line.type === "removed" ? "-" : " ";
          const prefixColor =
            line.type === "added" ? "var(--success)" : line.type === "removed" ? "var(--danger)" : "var(--text-dim)";

          return (
            <div
              key={li}
              className="file-diff-line"
              style={{
                display: "flex",
                minWidth: "100%",
                background: diffChangeBackground(line.type),
                borderLeft: diffChangeBorder(line.type),
              }}
            >
              <span
                style={lineNumberStyle}
              >
                {line.type === "removed" ? line.oldLineNo : line.newLineNo}
              </span>
              <span
                style={{
                  minWidth: 16,
                  padding: "0 6px",
                  color: prefixColor,
                  userSelect: "none",
                  flexShrink: 0,
                  fontWeight: 600,
                }}
              >
                {prefix}
              </span>
              <span
                className="file-diff-line-content"
                style={{
                  flexShrink: wrapLines ? 1 : 0,
                  minWidth: 0,
                  padding: "0 8px 0 0",
                  whiteSpace: wrapLines ? "pre-wrap" : "pre",
                  overflowWrap: wrapLines ? "anywhere" : "normal",
                  color: "var(--text)",
                }}
              >
                {highlight
                  ? (
                    <HighlightedText
                      text={line.text || ""}
                      language={language}
                      prismReady={prismReady}
                      isDark={isDark}
                      wrapLines={wrapLines}
                    />
                  )
                  : (line.text || " ")}
              </span>
            </div>
          );
        });
        return <div key={si}>{lines}</div>;
      })}
    </div>
  );
}

/**
 * The old file beside the new one, from the rows the chat's patch cards parse.
 * One grid of two equal columns, so a line keeps its neighbour on the other
 * side level with it. Its lines always wrap, as the patch cards' do: unwrapped,
 * a column must be as wide as the longest line on either side, and in a panel
 * narrower than one long line the new side sat wholly off screen.
 */
export function SplitDiffView({
  patch,
  language,
  prismReady,
  isDark,
}: {
  patch: string;
  language: string;
  prismReady: boolean;
  isDark: boolean;
}) {
  const { t } = useI18n();
  const rows = diffRows(patch);
  const isChange = (row: DiffRow) => row.left.type !== "context" || row.right.type !== "context";
  if (!rows.some((row) => row.type !== "gap" && isChange(row))) {
    return (
      <div style={{ padding: "12px 16px", fontSize: 12, color: "var(--text-dim)", fontFamily: "var(--font-mono)" }}>
        {t("i18n.noChanges")}
      </div>
    );
  }

  const { segments, shown } = collapseDiff(rows, isChange);
  // Each row is two highlighted lines: the same budget of lines as one column.
  const highlight = language !== "text" && prismReady && shown * 2 <= SOURCE_HIGHLIGHT_MAX_LINES;
  const cell = (cell: SplitDiffCell, side: "left" | "right", key: string) => (
    <div
      key={key}
      className="file-diff-line"
      style={{
        display: "flex",
        minWidth: 0,
        background: diffChangeBackground(cell.type),
        borderLeft: diffChangeBorder(cell.type),
        borderRight: side === "left" ? "1px solid var(--border)" : undefined,
      }}
    >
      <span style={FILE_LINE_NUMBER_STYLE}>{cell.lineNo ?? ""}</span>
      <span
        style={{
          minWidth: 16,
          padding: "0 6px",
          color: cell.type === "added" ? "var(--success)" : cell.type === "removed" ? "var(--danger)" : "var(--text-dim)",
          userSelect: "none",
          flexShrink: 0,
          fontWeight: 600,
        }}
      >
        {cell.type === "added" ? "+" : cell.type === "removed" ? "-" : " "}
      </span>
      <span
        className="file-diff-line-content"
        style={{
          flex: "1 1 auto",
          minWidth: 0,
          padding: "0 8px 0 0",
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
          color: "var(--text)",
        }}
      >
        {highlight && cell.type !== "empty"
          ? <HighlightedText text={cell.text} language={language} prismReady={prismReady} isDark={isDark} wrapLines />
          : (cell.text || " ")}
      </span>
    </div>
  );

  return (
    <div
      className="file-diff-view is-split"
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
        ...FILE_CODE_STYLE,
      }}
    >
      {segments.flatMap((seg, si) => seg.hidden
        ? [<DiffGapMarker key={si} count={seg.count} />]
        : seg.items.flatMap((row, ri) => [
          cell(row.left, "left", `${si}-${ri}-left`),
          cell(row.right, "right", `${si}-${ri}-right`),
        ]))}
    </div>
  );
}

// Only primitive props: the viewer re-renders for reasons of its own (the
// sidebar toggled, a watch reconnecting), which must not tokenize up to
// SOURCE_HIGHLIGHT_MAX_LINES lines again.
const MemoizedDiffView = memo(DiffView);

export function FileViewer({
  filePath,
  cwd,
  sourceSessionId,
  onOpenFile,
  onMentionLines,
  onAtMention,
  quoteActions,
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
      quoteActions={quoteActions}
      gitRefreshKey={gitRefreshKey}
      initialDisplayMode={initialDisplayMode}
      initialState={initialState}
      initialLines={initialLines}
      onStateChange={onStateChange}
      watchEnabled={watchEnabled}
    />
  );
}

function TextFileViewer({
  filePath,
  cwd,
  sourceSessionId,
  onOpenFile,
  onMentionLines,
  onAtMention,
  quoteActions,
  gitRefreshKey,
  initialDisplayMode,
  initialState,
  initialLines,
  onStateChange,
  watchEnabled = true,
}: Props) {
  const { isDark } = useTheme();
  const { t } = useI18n();
  const [data, setData] = useState<FileData | null>(null);
  const [gitDiff, setGitDiff] = useState<GitFileDiffResponse | null>(null);
  const [gitDiffLoading, setGitDiffLoading] = useState(false);
  const [gitDiffResolved, setGitDiffResolved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestedInitialDisplayMode = resolveInitialFileDisplayMode(initialState, initialDisplayMode);
  const initialWrapLines = resolveInitialWrapLines(initialState, filePath);
  const initialScrollTop = initialState?.scrollTop ?? 0;
  const initialScrollLeft = initialState?.scrollLeft ?? 0;
  const [displayMode, setDisplayMode] = useState<DisplayMode>(requestedInitialDisplayMode);
  const [wrapLines, setWrapLines] = useState(initialWrapLines);
  const [watching, setWatching] = useState(false);
  const [watchAttempt, superviseWatch] = useWatchRecovery();
  const esRef = useRef<EventSource | null>(null);
  const contentRequestRef = useRef(0);
  // The version of the content on screen; a reconnect that finds it unchanged
  // keeps what is loaded (Load more chunks, scroll, highlighting).
  const shownVersionRef = useRef<string | null>(null);
  const gitDiffRequestRef = useRef(0);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const markdownPreviewRef = useRef<HTMLDivElement | null>(null);
  // The content box as state too, so its width can choose the diff's columns.
  const [contentBox, setContentBox] = useState<HTMLDivElement | null>(null);
  const attachContentBox = useCallback((element: HTMLDivElement | null) => {
    contentRef.current = element;
    setContentBox(element);
  }, []);
  const boxDiffLayout = useDiffLayout(contentBox);
  const autoDiffAppliedRef = useRef(false);
  const defaultPreviewEligibleRef = useRef(
    initialState === undefined && initialDisplayMode === undefined,
  );
  const scrollRestorePendingRef = useRef(true);
  // The lines a link opened this viewer at, kept for its life: the tab forgets
  // them once the viewer reports its state, so a later remount restores the
  // reader's own scroll instead of jumping back.
  const [targetLines] = useState(initialLines);
  const viewerStateRef = useRef<FileViewerState>({
    displayMode: requestedInitialDisplayMode,
    wrapLines: initialWrapLines,
    scrollTop: initialScrollTop,
    scrollLeft: initialScrollLeft,
  });
  const onStateChangeRef = useRef(onStateChange);
  const [selectedLineRange, setSelectedLineRange] = useState<SelectedLineRange | null>(null);
  // Whole file for an HTML preview whose source view is still chunked.
  const [htmlFull, setHtmlFull] = useState<{ text?: string; error?: string } | null>(null);
  // The HTML preview's page URL (lib/html-preview.ts), or `fallback` when the
  // server grants none and the page goes into a srcDoc frame on its own.
  const [htmlFrame, setHtmlFrame] = useState<{ path: string; url?: string; version?: string | null; fallback?: boolean } | null>(null);

  onStateChangeRef.current = onStateChange;
  const onOpenFileRef = useRef(onOpenFile);
  onOpenFileRef.current = onOpenFile;

  const updateDisplayMode = useCallback((nextDisplayMode: DisplayMode) => {
    viewerStateRef.current.displayMode = nextDisplayMode;
    setDisplayMode(nextDisplayMode);
  }, []);

  const toggleWrapLines = useCallback(() => {
    setWrapLines((current) => {
      const next = !current;
      viewerStateRef.current.wrapLines = next;
      return next;
    });
  }, []);

  useEffect(() => {
    const nextState: FileViewerState = {
      displayMode: requestedInitialDisplayMode,
      wrapLines: initialWrapLines,
      scrollTop: initialScrollTop,
      scrollLeft: initialScrollLeft,
    };

    viewerStateRef.current = nextState;
    scrollRestorePendingRef.current = true;
    autoDiffAppliedRef.current = false;
    setDisplayMode(requestedInitialDisplayMode);
    setWrapLines(initialWrapLines);
  }, [
    filePath,
    sourceSessionId,
    requestedInitialDisplayMode,
    initialWrapLines,
    initialScrollTop,
    initialScrollLeft,
  ]);

  // A remounted viewer can receive the previous instance's saved state.
  // Only hand state back on unmount, or each restore publishes stale values.
  useEffect(() => () => {
    onStateChangeRef.current?.({ ...viewerStateRef.current });
  }, []);

  const fetchContent = useCallback((filePath: string, offset = 0) => {
    const requestId = ++contentRequestRef.current;
    return fetch(getFileApiUrl(filePath, "read", sourceSessionId, { offset: offset || undefined }))
      .then((r) => r.json())
      .then((d: FileData & { mtime?: string; error?: string }) => {
        if (requestId !== contentRequestRef.current) return null;
        if (d.error) {
          setError(d.error);
          return null;
        }
        shownVersionRef.current = fileVersion(d);
        setError(null);
        setData((current) => offset && current
          ? { ...d, content: current.content + d.content }
          : d);
        return d;
      })
      .catch((e) => {
        if (requestId !== contentRequestRef.current) return null;
        setError(String(e));
        return null;
      });
  }, [sourceSessionId]);

  const fetchGitDiff = useCallback(async (targetPath: string) => {
    const requestId = ++gitDiffRequestRef.current;
    setGitDiffLoading(true);
    if (!cwd) {
      setGitDiff(null);
      setGitDiffLoading(false);
      setGitDiffResolved(true);
      return;
    }

    try {
      const params = new URLSearchParams({ cwd, path: targetPath });
      const response = await fetch(`/api/git/diff?${params.toString()}`);
      const next = await response.json() as GitFileDiffResponse & { error?: string };
      if (requestId !== gitDiffRequestRef.current) return;
      setGitDiff(response.ok && next.supported && typeof next.patch === "string" ? next : null);
    } catch {
      if (requestId === gitDiffRequestRef.current) setGitDiff(null);
    } finally {
      if (requestId === gitDiffRequestRef.current) {
        setGitDiffLoading(false);
        setGitDiffResolved(true);
      }
    }
  }, [cwd]);

  // In-place editing (ADR 0009). The draft lives in a page-wide store, so a
  // remount (an evicted tab, a workspace switched back) finds it again.
  const draft = useFileDraft(filePath);
  const editing = draft !== undefined;
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [draftCopied, setDraftCopied] = useState(false);
  const [focusEditor, setFocusEditor] = useState(false);

  useEffect(() => {
    setSaveError(null);
    setDraftCopied(false);
    setFocusEditor(false);
  }, [filePath]);

  const startEditing = useCallback(() => {
    if (!data?.edit?.editable) return;
    setSaveError(null);
    setFocusEditor(true);
    startFileDraft(filePath, {
      text: editableText(data.content),
      base: data.edit.sha256,
      returnMode: displayMode,
    });
  }, [data, displayMode, filePath]);

  const finishEditing = useCallback(() => {
    const current = getFileDraft(filePath);
    endFileDraft(filePath);
    setSaveError(null);
    setDraftCopied(false);
    setFocusEditor(false);
    if (current) updateDisplayMode(current.returnMode);
  }, [filePath, updateDisplayMode]);

  const confirmDiscard = useCallback(() => {
    return !isFileDraftDirty(getFileDraft(filePath))
      || window.confirm(t("files.discardEdit", { file: getFileName(filePath) }));
  }, [filePath, t]);

  const cancelEditing = useCallback(() => {
    if (confirmDiscard()) finishEditing();
  }, [confirmDiscard, finishEditing]);

  const saveDraft = useCallback(async () => {
    const current = getFileDraft(filePath);
    if (!current || savingRef.current) return;
    // Nothing changed: Save is Done, with nothing written.
    if (!isFileDraftDirty(current) && !current.conflict) {
      finishEditing();
      return;
    }
    const { text, base, revision } = current;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await saveTextFile(filePath, text, base);
      // The answer belongs to the draft it was sent from, found by its revision:
      // cancelled and started again meanwhile, the path has a new draft it must
      // not touch; renamed meanwhile, the draft (and its tab, in another viewer)
      // is at the new path, and the answer still settles it there.
      if (!result.ok) {
        if (result.conflict) markFileDraftConflict(revision);
        else if (getFileDraftRevision(filePath, revision)) setSaveError(result.error);
        return;
      }
      const after = fileDraftAfterSave(revision, text);
      const moved = after.kind !== "gone" && after.filePath !== filePath;
      if (after.kind === "done") {
        if (moved) endFileDraft(after.filePath);
        else finishEditing();
      }
      // The view shows the saved file even without a watch; the watch's own
      // change event reads the git diff again, as after an agent's write. A
      // renamed file's new viewer read it itself.
      if (!moved) await fetchContent(filePath);
      // Typing during the save goes on from the saved text. Rebased after the
      // read, so the new read and the new base land together.
      if (after.kind === "typed") rebaseFileDraft(revision, text, result.sha256);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [fetchContent, filePath, finishEditing]);

  // Back to the file as it is on disk, dropping the draft (after asking).
  const reloadDraft = useCallback(async () => {
    if (!confirmDiscard()) return;
    const confirmed = getFileDraft(filePath);
    if (!confirmed) return;
    const { revision, text } = confirmed;
    const fresh = await fetchContent(filePath);
    // Only the draft the user agreed to drop, as it was then: text typed while
    // the read ran, a failed read, or one a newer watch read superseded (null)
    // leaves the draft as it is, and Reload can be pressed again.
    const current = getFileDraftRevision(filePath, revision);
    if (!fresh || !current || current.text !== text) return;
    setSaveError(null);
    if (fresh.edit?.editable) {
      startFileDraft(filePath, {
        text: editableText(fresh.content),
        base: fresh.edit.sha256,
        returnMode: current.returnMode,
      });
    } else {
      finishEditing();
    }
  }, [confirmDiscard, fetchContent, filePath, finishEditing]);

  const copyDraft = useCallback(() => {
    const current = getFileDraft(filePath);
    if (!current) return;
    copyText(current.text).then(() => setDraftCopied(true), () => setDraftCopied(false));
  }, [filePath]);

  // The file on disk is no longer the one the draft started from: the last
  // save said so, or the watch brought a newer read.
  const changedOnDisk = editing && (
    draft.conflict
    || (data?.edit !== undefined && (!data.edit.editable || data.edit.sha256 !== draft.base))
  );

  // Reset and load the file itself when its identity changes. Live watching is
  // managed separately so pausing it never clears the displayed content.
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setData(null);
    setGitDiff(null);
    setGitDiffResolved(false);
    setWatching(false);
    shownVersionRef.current = null;

    fetchContent(filePath).finally(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [filePath, fetchContent, sourceSessionId]);

  useEffect(() => {
    setWatching(false);

    if (esRef.current) {
      esRef.current.close();
      esRef.current = null;
    }

    if (!watchEnabled) return;

    let active = true;
    const synchronize = () => {
      void fetchContent(filePath);
      void fetchGitDiff(filePath);
    };

    const es = trackEventSource("file-watch", openEvents(getFileApiUrl(filePath, "watch", sourceSessionId)), filePath);
    esRef.current = es;
    const stopSupervising = superviseWatch(es);

    es.addEventListener("connected", () => {
      setWatching(true);
      // The server emits connected only after its watcher exists. Reading now
      // closes the gap between the last snapshot and live events, unless the
      // file on screen is still the one on disk (a reconnect). The diff is read
      // again either way: a commit made meanwhile changes it, not the file.
      const shown = shownVersionRef.current;
      if (shown === null) {
        synchronize();
        return;
      }
      fetch(getFileApiUrl(filePath, "meta", sourceSessionId))
        .then((response) => response.json())
        .then((meta: { size?: number; mtime?: string }) => {
          if (!active) return;
          if (fileVersionChanged(shownVersionRef.current, fileVersion(meta))) synchronize();
          else void fetchGitDiff(filePath);
        })
        .catch(() => {
          if (active) synchronize();
        });
    });

    es.addEventListener("change", synchronize);

    const markDisconnected = () => {
      setWatching(false);
    };
    es.addEventListener("error", markDisconnected);
    es.onerror = markDisconnected;

    return () => {
      active = false;
      es.close();
      stopSupervising();
      if (esRef.current === es) esRef.current = null;
    };
  }, [filePath, fetchContent, fetchGitDiff, sourceSessionId, watchEnabled, watchAttempt, superviseWatch]);

  // A hidden tab (or a closed panel) skips git refreshes: its watch's
  // `connected` reads the diff again when it is shown.
  const diffReadForRef = useRef<{ key: unknown; read: typeof fetchGitDiff; path: string } | null>(null);
  useEffect(() => {
    if (!watchEnabled) return;
    const seen = diffReadForRef.current;
    if (seen && seen.key === gitRefreshKey && seen.read === fetchGitDiff && seen.path === filePath) return;
    diffReadForRef.current = { key: gitRefreshKey, read: fetchGitDiff, path: filePath };
    void fetchGitDiff(filePath);
  }, [fetchGitDiff, filePath, gitRefreshKey, watchEnabled]);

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
  }, [data, isDelimitedTable, updateDisplayMode]);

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
  }, [htmlPreviewActive, htmlVersion, filePath, sourceSessionId]);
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
  }, [needsHtmlFull, data, filePath, sourceSessionId]);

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
  }, [requestedInitialDisplayMode, hasGitDiff, updateDisplayMode]);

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
  }, [data?.content, displayMode, onMentionLines]);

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
  }, [displayMode, mentionLineRange, onMentionLines]);

  // Picking an element in the HTML preview (lib/html-preview-pick.ts). A page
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
  }, [
    data?.content,
    data?.truncated,
    displayMode,
    effectiveDisplayMode,
    error,
    gitDiffResolved,
    hasGitDiff,
    isBinary,
    isDeletedDiff,
    loading,
    requestedInitialDisplayMode,
    targetLines,
  ]);

  // Load more by itself until a link's first line is loaded whole. A chunk
  // that failed stops it: each failure ends `loadingMore`, which would fire
  // this again with the same offset, hundreds of requests a second.
  const targetLineLoaded = !targetLines || !data?.truncated || sourceLines.length > targetLines.start;
  useEffect(() => {
    if (targetLineLoaded || error || !scrollRestorePendingRef.current || loadingMore || !data?.truncated) return;
    setLoadingMore(true);
    void fetchContent(filePath, data.nextOffset).finally(() => setLoadingMore(false));
  }, [data, error, fetchContent, filePath, loadingMore, targetLineLoaded]);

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
  }, [cwd, filePath, hasOpenFile, sourceSessionId]);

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
              {quoteActions && (
                <QuoteSelectionPopover {...quoteActions} rootRef={markdownPreviewRef} filePath={getRelativeFilePath(filePath, cwd)} />
              )}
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
          {quoteActions && (
            <QuoteSelectionPopover {...quoteActions} rootRef={markdownPreviewRef} filePath={getRelativeFilePath(filePath, cwd)} />
          )}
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

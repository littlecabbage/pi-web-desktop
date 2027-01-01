import { apiFetch as fetch, openEvents } from "@pi-web-desktop/component-sdk/client";
import { useEffect, useState, useRef, useCallback } from "react";
import { useTheme } from "@web/platform/useTheme";
import { getFileName } from "@pi-web-desktop/contracts/file-paths";
import { fileVersion, fileVersionChanged } from "@pi-web-desktop/contracts/file-version";
import { trackEventSource } from "@web/platform/page-debug";
import { getFileApiUrl, useWatchRecovery } from "@web/workspace/files/viewer/useFileWatch";
import { copyText } from "@web/platform/clipboard";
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
} from "@web/workspace/files/drafts/file-drafts";
import { saveTextFile } from "@web/client/file-manage-client";
import { editableText } from "@web/workspace/files/editor/text-editor";
import type { GitFileDiffResponse } from "@pi-web-desktop/contracts/git-changes";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import {
  resolveInitialFileDisplayMode,
  resolveInitialWrapLines,
  type FileViewerDisplayMode as DisplayMode,
  type FileViewerState,
} from "@web/workspace/files/viewer/file-viewer-state";
import type { Props, FileData } from "./viewer-types";
import type { SelectedLineRange } from "./SourceCode";
import { useDiffLayout } from "./FileDiff";

export function useFileContent({
  filePath,
  cwd,
  sourceSessionId,
  onOpenFile,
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
  // The HTML preview's page URL (apps/server/src/http/html-preview.ts), or `fallback` when the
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

  return {
    isDark, t, data, gitDiff, gitDiffLoading, gitDiffResolved, loading, loadingMore, setLoadingMore, error,
    requestedInitialDisplayMode, displayMode, wrapLines, watching, contentRef, markdownPreviewRef,
    attachContentBox, boxDiffLayout, autoDiffAppliedRef, defaultPreviewEligibleRef, scrollRestorePendingRef,
    targetLines, viewerStateRef, selectedLineRange, setSelectedLineRange, htmlFull, setHtmlFull, htmlFrame,
    setHtmlFrame, onOpenFileRef, updateDisplayMode, toggleWrapLines, fetchContent, draft, saving,
    saveError, draftCopied, focusEditor, startEditing, cancelEditing, saveDraft, reloadDraft, copyDraft,
    changedOnDisk,
  };
}

import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import React, { useRef, useCallback, useEffect, useLayoutEffect } from "react";
import type { SessionInfo } from "@pi-web-desktop/session-content/types";
import {
  AT_RESULT_LIMIT,
  buildEntriesFromFiles,
  buildAtInsertText,
  nextAtQuery,
  filterFileEntries,
  narrowPathListing,
  type FileIndexEntry,
  type PathListingResponse,
} from "@pi-web-desktop/component-sdk/file-fuzzy";
import { isOutsideCwdPathQuery } from "@pi-web-desktop/component-sdk/at-path";
import { useDebouncedQuery } from "@/hooks/useDebouncedQuery";
import { extractHashQuery, filterSessionEntries, HASH_RESULT_LIMIT } from "@web/sessions/catalog/session-fuzzy";
import { readListedSessions } from "@web/sessions/catalog/listed-sessions";
import { showCompletionMenu, subscribeUpwardMenuMaxHeight } from "@web/chat/composer/composer-menus";
import { useTokenMenu } from "@web/chat/composer/useTokenMenu";
import { replaceTextareaRange } from "@web/chat/composer/composer-textarea";
import type { Props } from "./composer-types";
import type { useComposerDraft } from "./useComposerDraft";
import type { useCompletionState } from "./useCompletionState";
import type { useComposerHandle } from "./useComposerHandle";

export function useMentionCompletion({ props, draft, completion, inputBridge }: {
  props: Props;
  draft: ReturnType<typeof useComposerDraft>;
  completion: ReturnType<typeof useCompletionState>;
  inputBridge: ReturnType<typeof useComposerHandle>;
}) {
  const { inputHistory = [], extensionUiOpen = false, cwd } = props;
  const { value, setValue, textareaRef, valueRef } = draft;
  const {
    argumentCompletionIndex, setArgumentCompletionMaxHeight, atQuery, setAtQuery, pickedFileRef, hashQuery,
    setHashQuery, setHashMenuMaxHeight, hashSessions, setHashSessions, hashLoading, setHashLoading,
    historyMenuOpen, historyActiveIndex, setHistoryActiveIndex, fileIndex, setFileIndex, setFileIndexLoading,
    argumentCompletionItemRefs, argumentCompletionMenuRef, atItemRefs, hashMenuRef, hashItemRefs,
    hashFetchingRef, historyItemRefs, fileIndexMetaRef, fileIndexFetchingRef, argumentCompletionVisible,
  } = completion;
  const { addSessionReference } = inputBridge;

  // ── @ file autocomplete ──────────────────────────────────────────────────
  // Recomputed from the text before the caret on every change/caret move.
  // Disabled entirely when there is no cwd (new session without a directory).
  const updateAtQuery = useCallback((text: string, cursor: number | null) => {
    if (!cwd) {
      setAtQuery(null);
      return;
    }
    const pos = cursor ?? text.length;
    const picked = pickedFileRef.current;
    if (picked && text.slice(0, pos) === `${picked.before}${picked.inserted} `) {
      setAtQuery(null);
      return;
    }
    pickedFileRef.current = undefined;
    setAtQuery((previous) => nextAtQuery(
      picked ? { start: picked.before.length, query: "", quoted: false, folder: picked } : previous, text, pos,
    ));
  }, [cwd, pickedFileRef, setAtQuery]);

  const updateHashQuery = useCallback((text: string, cursor: number | null) => {
    const pos = cursor ?? text.length;
    setHashQuery(extractHashQuery(text.slice(0, pos)));
  }, [setHashQuery]);

  const atQueryText = atQuery?.query ?? null;
  // A token naming a directory as the filesystem has it (`../`, `./`, `~/`,
  // absolute) lists that directory on demand (app/api/file-index/browse)
  // instead of filtering the project index.
  const atPathQuery = atQueryText !== null && isOutsideCwdPathQuery(atQueryText) ? atQueryText : null;
  const atLocalMatches: FileIndexEntry[] = React.useMemo(() => (
    atQueryText !== null && atPathQuery === null && fileIndex && fileIndex.cwd === cwd
      ? filterFileEntries(fileIndex.entries, atQueryText)
      : []
  ), [atQueryText, atPathQuery, fileIndex, cwd]);

  // When the client index is truncated (repo larger than the index cap),
  // local filtering cannot see deep files, so queries are also ranked
  // server-side against the full listing. Local matches render immediately
  // and are replaced when the (debounced) server result for the current
  // query arrives; stale responses are ignored via the query/cwd tag.
  const needsServerSearch = Boolean(atPathQuery === null && atQueryText && fileIndex?.truncated && fileIndex.cwd === cwd);
  // A failed search leaves the local matches up; the next keystroke retries.
  const indexSearch = useDebouncedQuery<{ matches?: FileIndexEntry[] }>(
    needsServerSearch && cwd && atQueryText
      ? `/api/file-index?cwd=${encodeURIComponent(cwd)}&q=${encodeURIComponent(atQueryText)}`
      : null,
  );
  const serverResultInUse = indexSearch.data !== null;

  // Debounced like the index search: one request per paused prefix, under the
  // prefix as typed. While the next one is in flight, the previous listing
  // narrows by the segment begun when it listed the same directory, so typing
  // on inside a directory never blanks the menu.
  const pathListing = useDebouncedQuery<PathListingResponse>(
    atPathQuery !== null && cwd
      ? `/api/file-index/browse?cwd=${encodeURIComponent(cwd)}&path=${encodeURIComponent(atPathQuery)}`
      : null,
  );
  const pathListingData = pathListing.data;
  const lastPathListing = useRef<{ cwd: string; query: string; data: PathListingResponse } | null>(null);
  useEffect(() => {
    if (pathListingData && atPathQuery !== null && cwd) lastPathListing.current = { cwd, query: atPathQuery, data: pathListingData };
  }, [pathListingData, atPathQuery, cwd]);

  // The menu shows AT_RESULT_LIMIT rows like the index does; a listing with
  // more keeps its count for the label.
  const atMatches: FileIndexEntry[] = React.useMemo(() => {
    if (atPathQuery !== null) {
      // Another session's `../` is another folder: only this cwd's listing narrows.
      const last = lastPathListing.current?.cwd === cwd ? lastPathListing.current : null;
      const entries = pathListingData?.entries ?? narrowPathListing(atPathQuery, last);
      return entries.slice(0, AT_RESULT_LIMIT);
    }
    return serverResultInUse && indexSearch.data ? indexSearch.data.matches ?? [] : atLocalMatches;
  }, [atPathQuery, pathListingData, serverResultInUse, indexSearch.data, atLocalMatches, cwd]);
  const atMatchCount = atPathQuery !== null && pathListingData ? pathListingData.entries?.length ?? 0 : atMatches.length;
  // A listing's own answer counts every match, not just the rows the menu
  // shows; only the server's cap makes that count a lower bound.
  const atMatchCountCapped = atPathQuery !== null && Boolean(pathListingData?.truncated);

  // Open/reset the menu whenever the @token appears or changes (as the slash
  // menu does: Escape closes it, the next keystroke re-opens it).
  const atTokenKey = atQuery === null ? null : `${atQuery.start}:${atQuery.quoted ? 1 : 0}:${atQuery.query}`;
  const {
    open: atMenuOpen, index: atActiveIndex, select: setAtActiveIndex, close: closeAtMenu,
  } = useTokenMenu(atTokenKey, atMatches.length);

  // Fetch the file index when the menu opens. The server caches per cwd for
  // ~10s, so re-opening refreshes cheaply; while typing nothing refetches.
  // A path query never reads it: the index holds only the cwd's files.
  const atIndexTokenActive = atQuery !== null && atPathQuery === null;
  useEffect(() => {
    if (!atIndexTokenActive || !cwd) return;
    const meta = fileIndexMetaRef.current;
    if (meta && meta.cwd === cwd && Date.now() - meta.fetchedAt < 10_000) return;
    if (fileIndexFetchingRef.current === cwd) return;
    fileIndexFetchingRef.current = cwd;
    const fetchCwd = cwd;
    setFileIndexLoading(true);
    fetch(`/api/file-index?cwd=${encodeURIComponent(fetchCwd)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`file index failed: ${res.status}`);
        return res.json() as Promise<{ files?: string[]; truncated?: boolean }>;
      })
      .then((data) => {
        setFileIndex({ cwd: fetchCwd, entries: buildEntriesFromFiles(data.files ?? []), truncated: !!data.truncated });
        fileIndexMetaRef.current = { cwd: fetchCwd, fetchedAt: Date.now() };
      })
      .catch(() => {
        // Leave any previous index in place; next open retries.
        fileIndexMetaRef.current = null;
      })
      .finally(() => {
        fileIndexFetchingRef.current = null;
        setFileIndexLoading(false);
      });
  }, [atIndexTokenActive, cwd, fileIndexFetchingRef, fileIndexMetaRef, setFileIndex, setFileIndexLoading]);

  // ── # session autocomplete ──────────────────────────────────────────────
  // The composer's project root (from the catalogue) ranks that project's
  // sessions first, as OpenCode ranks its @ session search.
  const currentProjectRoot = React.useMemo(() => {
    if (!cwd || !hashSessions) return undefined;
    return hashSessions.find((s) => s.cwd === cwd)?.projectRoot ?? undefined;
  }, [cwd, hashSessions]);

  const hashMatches: SessionInfo[] = React.useMemo(() => (
    hashQuery !== null && hashSessions
      ? filterSessionEntries(hashSessions, hashQuery.query, HASH_RESULT_LIMIT, currentProjectRoot)
      : []
  ), [hashQuery, hashSessions, currentProjectRoot]);

  const hashTokenKey = hashQuery === null ? null : `${hashQuery.start}:${hashQuery.query}`;
  const {
    open: hashTokenOpen, index: hashActiveIndex, select: setHashActiveIndex, close: closeHashMenu,
  } = useTokenMenu(hashTokenKey, hashMatches.length);
  const hashMenuOpen = hashTokenOpen && showCompletionMenu(hashQuery?.query ?? null, hashMatches.length, hashLoading);

  // Load from the token, not the visible rows: a pasted #query needs the
  // catalogue before it can have a match. Esc still dismisses that token.
  // Each opening takes the sidebar's list as it is then.
  useEffect(() => {
    if (!hashTokenOpen || hashFetchingRef.current) return;
    hashFetchingRef.current = true;
    setHashLoading(true);
    readListedSessions()
      .then(setHashSessions)
      .catch(() => {
        // Leave the menu empty; the next open retries.
      })
      .finally(() => {
        hashFetchingRef.current = false;
        setHashLoading(false);
      });
  }, [hashTokenOpen, hashFetchingRef, setHashLoading, setHashSessions]);

  const applyHashCompletion = useCallback((session: SessionInfo) => {
    if (!hashQuery) return;
    const ta = textareaRef.current;
    const caret = ta?.selectionStart ?? value.length;
    // The query leaves the draft by state, not by typing it out: the chip takes
    // its place, and a native edit here raced the controlled value (the text
    // came back on the next render).
    const next = `${value.slice(0, hashQuery.start)}${value.slice(caret)}`;
    valueRef.current = next;
    setValue(next);
    if (ta) {
      ta.value = next;
      ta.setSelectionRange(hashQuery.start, hashQuery.start);
    }
    closeHashMenu();
    addSessionReference({
      id: session.id,
      title: session.name || session.firstMessage || session.id,
      cwd: session.cwd,
      modified: session.modified,
    });
  }, [hashQuery, addSessionReference, value, closeHashMenu, setValue, textareaRef, valueRef]);

  useEffect(() => {
    hashItemRefs.current.length = hashMatches.length;
  }, [hashMatches.length, hashItemRefs]);

  useEffect(() => {
    if (!hashMenuOpen || extensionUiOpen) return;
    hashItemRefs.current[hashActiveIndex]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [hashActiveIndex, hashMenuOpen, extensionUiOpen, hashItemRefs]);

  useLayoutEffect(() => {
    if (!hashMenuOpen || hashQuery === null || extensionUiOpen) {
      setHashMenuMaxHeight(null);
      return;
    }
    const menu = hashMenuRef.current;
    if (!menu) return;
    return subscribeUpwardMenuMaxHeight(menu, (nextHeight) => {
      setHashMenuMaxHeight((current) => current === nextHeight ? current : nextHeight);
    });
  }, [hashMenuOpen, hashQuery, extensionUiOpen, hashMenuRef, setHashMenuMaxHeight]);

  const applyAtCompletion = useCallback((entry: FileIndexEntry) => {
    if (!atQuery) return;
    const ta = textareaRef.current;
    if (!ta) return;
    const cursor = ta.selectionStart ?? ta.value.length;
    // Completing inside a quoted token ("my dir/… with the caret before the
    // closing quote): replace that old quote too, since the insertion has one.
    const replaceEnd = cursor + (atQuery.quoted && ta.value[cursor] === '"' ? 1 : 0);
    const insert = buildAtInsertText(entry.path, entry.isDir, atQuery.quoted);
    const newPos = atQuery.start + insert.cursorOffset;
    replaceTextareaRange(ta, atQuery.start, replaceEnd, insert.text, insert.cursorOffset);
    // The native input event updates the controlled value. Re-derive using the
    // adjusted caret because quoted directories place it before the last quote.
    const before = ta.value.slice(0, atQuery.start);
    pickedFileRef.current = entry.isDir ? undefined : { before, inserted: insert.text.trimEnd() };
    const folder = entry.isDir ? { before, inserted: insert.text.slice(0, insert.cursorOffset) } : undefined;
    setAtQuery(nextAtQuery(folder ? { ...atQuery, folder } : null, ta.value, newPos));
  }, [atQuery, pickedFileRef, setAtQuery, textareaRef]);

  useEffect(() => {
    atItemRefs.current.length = atMatches.length;
  }, [atMatches.length, atItemRefs]);

  useLayoutEffect(() => {
    if (!argumentCompletionVisible || extensionUiOpen) {
      setArgumentCompletionMaxHeight(null);
      return;
    }
    const menu = argumentCompletionMenuRef.current;
    if (!menu) return;
    return subscribeUpwardMenuMaxHeight(menu, (height) => setArgumentCompletionMaxHeight((current) => current === height ? current : height));
  }, [argumentCompletionVisible, extensionUiOpen, argumentCompletionMenuRef, setArgumentCompletionMaxHeight]);

  useEffect(() => {
    if (argumentCompletionVisible) argumentCompletionItemRefs.current[argumentCompletionIndex]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [argumentCompletionIndex, argumentCompletionVisible, argumentCompletionItemRefs]);

  useEffect(() => {
    if (!atMenuOpen) return;
    atItemRefs.current[atActiveIndex]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [atActiveIndex, atMenuOpen, atItemRefs]);

  useEffect(() => {
    if (historyActiveIndex >= inputHistory.length) {
      setHistoryActiveIndex(Math.max(0, inputHistory.length - 1));
    }
  }, [inputHistory.length, historyActiveIndex, setHistoryActiveIndex]);

  useEffect(() => {
    historyItemRefs.current.length = inputHistory.length;
  }, [inputHistory.length, historyItemRefs]);

  useEffect(() => {
    if (!historyMenuOpen || extensionUiOpen) return;
    historyItemRefs.current[historyActiveIndex]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [historyActiveIndex, historyMenuOpen, extensionUiOpen, historyItemRefs]);

  return {
    atMatches, atMenuOpen, atActiveIndex, setAtActiveIndex, closeAtMenu, hashMatches, hashActiveIndex,
    setHashActiveIndex, closeHashMenu, hashMenuOpen, applyHashCompletion, applyAtCompletion, updateAtQuery,
    updateHashQuery, atPathQuery, needsServerSearch, serverResultInUse, pathListing, atMatchCount,
    atMatchCountCapped,
  };
}

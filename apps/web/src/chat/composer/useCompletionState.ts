import { useRef, useState } from "react";
import type { SessionInfo } from "@pi-web-desktop/session-content/types";
import type { AtQueryMatch, FileIndexEntry } from "@pi-web-desktop/component-sdk/file-fuzzy";
import type { HashQueryMatch } from "@web/sessions/catalog/session-fuzzy";
import { argumentCompletionSnapshotKey, argumentCompletionSnapshotIsCurrent } from "@web/chat/composer/composer-argument-completion";
import type { Props } from "./composer-types";
import type { useComposerDraft } from "./useComposerDraft";

export function useCompletionState(props: Props, draft: ReturnType<typeof useComposerDraft>) {
  const { extensionUiOpen = false, draftKey, cwd } = props;
  const { value, textareaRef, isComposingRef } = draft;

  const [argumentCompletions, setArgumentCompletions] = useState<Array<{ value: string; label: string; description?: string }>>([]);
  const argumentCompletionsRef = useRef(argumentCompletions);
  argumentCompletionsRef.current = argumentCompletions;
  const [argumentCompletionIndex, setArgumentCompletionIndex] = useState(0);
  const [argumentCompletionMaxHeight, setArgumentCompletionMaxHeight] = useState<number | null>(null);
  const [argumentCaretRevision, setArgumentCaretRevision] = useState(0);
  const [slashMenuMaxHeight, setSlashMenuMaxHeight] = useState<number | null>(null);
  const [atQuery, setAtQuery] = useState<AtQueryMatch | null>(null);
  /** The file the @ menu just inserted, until the next edit: a backspace into it reopens the menu, as in the TUI. */
  const pickedFileRef = useRef<AtQueryMatch["folder"]>(undefined);
  const [atMenuMaxHeight, setAtMenuMaxHeight] = useState<number | null>(null);
  // # session autocomplete: like @ for files, but the completion inserts a
  // reference token whose transcript the server quotes at send time
  // (packages/session-content/src/session-reference.ts).
  const [hashQuery, setHashQuery] = useState<HashQueryMatch | null>(null);
  const [hashMenuMaxHeight, setHashMenuMaxHeight] = useState<number | null>(null);
  const [hashSessions, setHashSessions] = useState<SessionInfo[] | null>(null);
  const [hashLoading, setHashLoading] = useState(false);
  const [historyMenuOpen, setHistoryMenuOpen] = useState(false);
  const [historyActiveIndex, setHistoryActiveIndex] = useState(0);
  const [fileIndex, setFileIndex] = useState<{ cwd: string; entries: FileIndexEntry[]; truncated: boolean } | null>(null);
  const [fileIndexLoading, setFileIndexLoading] = useState(false);
  const [skillDormancyState, setSkillDormancyState] = useState<{
    cwd: string;
    values: Record<string, boolean>;
  } | null>(null);
  const skillDormancy = cwd && skillDormancyState?.cwd === cwd
    ? skillDormancyState.values
    : {};
  const historyMenuRef = useRef<HTMLDivElement>(null);
  const slashCommandsRequestedRef = useRef(false);
  const argumentCompletionRequestRef = useRef(0);
  const argumentCompletionAbortRef = useRef<AbortController | null>(null);
  const argumentCompletionSnapshotRef = useRef<string | null>(null);
  const argumentCompletionRequestSnapshotRef = useRef<string | null>(null);
  const argumentCompletionSuppressedRef = useRef<string | null>(null);
  const slashMenuRef = useRef<HTMLDivElement>(null);
  const slashItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const argumentCompletionItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const argumentCompletionMenuRef = useRef<HTMLDivElement>(null);
  const atMenuRef = useRef<HTMLDivElement>(null);
  const atItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hashMenuRef = useRef<HTMLDivElement>(null);
  const hashItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hashFetchingRef = useRef(false);
  const historyItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const fileIndexMetaRef = useRef<{ cwd: string; fetchedAt: number } | null>(null);
  const fileIndexFetchingRef = useRef<string | null>(null);
  const argumentCompletionVisible = !extensionUiOpen && !isComposingRef.current && argumentCompletions.length > 0
    && argumentCompletionSnapshotIsCurrent(argumentCompletionSnapshotRef.current, argumentCompletionSnapshotKey(
      textareaRef.current?.value ?? value,
      textareaRef.current?.selectionStart ?? 0,
      textareaRef.current?.selectionEnd ?? 0,
      draftKey,
    ));

  return {
    setArgumentCompletions, setAtQuery, setHashQuery, setHistoryMenuOpen, argumentCompletionRequestRef,
    argumentCompletionAbortRef, argumentCompletionSnapshotRef, argumentCompletionRequestSnapshotRef,
    argumentCompletionSuppressedRef, atQuery, skillDormancy, argumentCompletionIndex,
    setArgumentCompletionMaxHeight, pickedFileRef, hashQuery, setHashMenuMaxHeight, hashSessions,
    setHashSessions, hashLoading, setHashLoading, historyMenuOpen, historyActiveIndex, setHistoryActiveIndex,
    fileIndex, setFileIndex, setFileIndexLoading, argumentCompletionItemRefs, argumentCompletionMenuRef,
    atItemRefs, hashMenuRef, hashItemRefs, hashFetchingRef, historyItemRefs, fileIndexMetaRef,
    fileIndexFetchingRef, argumentCompletionVisible, argumentCompletionsRef, setArgumentCompletionIndex,
    argumentCaretRevision, setArgumentCaretRevision, slashItemRefs, argumentCompletions, setSlashMenuMaxHeight,
    setAtMenuMaxHeight, setSkillDormancyState, slashCommandsRequestedRef, slashMenuRef, atMenuRef,
    historyMenuRef, argumentCompletionMaxHeight, slashMenuMaxHeight, atMenuMaxHeight, hashMenuMaxHeight,
    fileIndexLoading,
  };
}

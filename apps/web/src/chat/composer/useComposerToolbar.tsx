import React, { useRef, useEffect, useLayoutEffect } from "react";
import { formatCompactCount } from "@web/sessions/history/session-stats-format";
import type { Props } from "./composer-types";
import { isRunEndStrayClick } from "./composer-layout";
import type { useComposerControls } from "./useComposerControls";
import type { useComposerDraft } from "./useComposerDraft";
import type { useCompletionState } from "./useCompletionState";
import type { useComposerSubmit } from "./useComposerSubmit";

export function useComposerToolbar({ props, controls, draft, completion, submission }: {
  props: Props;
  controls: ReturnType<typeof useComposerControls>;
  draft: ReturnType<typeof useComposerDraft>;
  completion: ReturnType<typeof useCompletionState>;
  submission: ReturnType<typeof useComposerSubmit>;
}) {
  const { isStreaming, compactResult, thinkingLevel, thinkingLevelMap, compact = false } = props;
  const {
    t, isMobile, setThinkingDropdownOpen, setControlsMenuOpen, thinkingDropdownRef, controlsMenuRef,
  } = controls;
  const { value, attachedImages, textareaRef } = draft;
  const { setHistoryMenuOpen, historyMenuRef } = completion;
  const { handleSend } = submission;

  const compactSavedTokens = compactResult
    ? Math.max(0, compactResult.tokensBefore - compactResult.estimatedTokensAfter)
    : 0;
  const compactResultText = compactResult
    ? `${compactResult.reason && compactResult.reason !== "manual" ? `${compactResult.reason[0].toUpperCase()}${compactResult.reason.slice(1)} ` : t("chat.compacted")} ${formatCompactCount(compactResult.tokensBefore)} -> ${formatCompactCount(compactResult.estimatedTokensAfter)} tokens (${t("chat.tokensSaved", { saved: formatCompactCount(compactSavedTokens) })})`
    : null;
  const resolvedThinkingLevel = thinkingLevel && thinkingLevel !== "auto" ? thinkingLevel : null;
  const thinkingDisplayLabel = (() => {
    const lvl = resolvedThinkingLevel ?? "auto";
    if (lvl === "auto" || !thinkingLevelMap) return lvl;
    return thinkingLevelMap[lvl] ?? lvl;
  })();

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (thinkingDropdownRef.current && !thinkingDropdownRef.current.contains(e.target as Node)) {
        setThinkingDropdownOpen(false);
      }
      if (controlsMenuRef.current && !controlsMenuRef.current.contains(e.target as Node)) {
        setControlsMenuOpen(false);
      }
      if (historyMenuRef.current && !historyMenuRef.current.contains(e.target as Node) && !textareaRef.current?.contains(e.target as Node)) {
        setHistoryMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [controlsMenuRef, historyMenuRef, setControlsMenuOpen, setHistoryMenuOpen, setThinkingDropdownOpen, textareaRef, thinkingDropdownRef]);

  // Set in the commit that swaps Stop for Compact, before any click can reach it.
  const runEndedAtRef = useRef(Number.NEGATIVE_INFINITY);
  useLayoutEffect(() => {
    if (!isStreaming) return;
    return () => { runEndedAtRef.current = performance.now(); };
  }, [isStreaming]);
  const isStrayClick = (e: React.MouseEvent) => isRunEndStrayClick(e.detail, performance.now() - runEndedAtRef.current);

  useEffect(() => {
    if (!isMobile) setControlsMenuOpen(false);
  }, [isMobile, setControlsMenuOpen]);

  const sendButton = (
    <button type="button" className={compact ? "composer-send compact" : "composer-send"} onClick={handleSend}
      disabled={!value.trim() && !attachedImages.length}
      title={t("chat.send")} aria-label={t("chat.send")}>{compact && t("chat.send")}</button>
  );

  return { compactResultText, resolvedThinkingLevel, thinkingDisplayLabel, isStrayClick, sendButton };
}

import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import React, { useMemo, useRef, useState, useCallback, useEffect, useLayoutEffect } from "react";
import type { SkillsResponse } from "@pi-web-desktop/contracts/api-types";
import type { ModelSelectorOption } from "@web/models/selector/ModelSelector";
import { subscribeUpwardMenuMaxHeight } from "@web/chat/composer/composer-menus";
import { pasteIntoComposer } from "@web/chat/composer/composer-paste";
import { autoGrowTextarea } from "@web/chat/composer/composer-textarea";
import type { Props } from "./composer-types";
import type { useComposerDraft } from "./useComposerDraft";
import type { useCompletionState } from "./useCompletionState";
import type { useComposerAttachments } from "./useComposerAttachments";
import type { useComposerSubmit } from "./useComposerSubmit";
import type { useMentionCompletion } from "./useMentionCompletion";

export function useComposerEditor({ props, draft, completion, media, submission, mentions }: {
  props: Props;
  draft: ReturnType<typeof useComposerDraft>;
  completion: ReturnType<typeof useCompletionState>;
  media: ReturnType<typeof useComposerAttachments>;
  submission: ReturnType<typeof useComposerSubmit>;
  mentions: ReturnType<typeof useMentionCompletion>;
}) {
  const {
    model, modelNames, modelList, onLoadSlashCommands, extensionUiOpen = false, draftKey, cwd, onAttachFiles,
    compact = false,
  } = props;
  const {
    value, setValue, attachedImages, attachedReferences, textareaRef, isComposingRef, pendingPasteRef,
    draftKeyRef, valueRef, attachedImagesRef, attachedReferencesRef,
  } = draft;
  const {
    setSlashMenuMaxHeight, atQuery, setAtMenuMaxHeight, setHistoryMenuOpen, setSkillDormancyState,
    slashCommandsRequestedRef, slashMenuRef, slashItemRefs, atMenuRef,
  } = completion;
  const { processImageFiles } = media;
  const { slashQuery, displayedSlashCommands, slashTokenOpen, slashActiveIndex, slashMenuOpen } = submission;
  const { updateAtQuery, updateHashQuery, atMenuOpen } = mentions;

  // An edit followed by undo still invalidates an outstanding replacement.
  const currentRevision = useRef(0);
  const [revision, setRevision] = useState(0);
  const invalidateSnapshot = useCallback(() => setRevision(++currentRevision.current), []);
  const attachments = useMemo(() => ({
    images: attachedImages.length, references: attachedReferences.length,
  }), [attachedImages, attachedReferences]);
  const isCurrent = () => revision === currentRevision.current && !isComposingRef.current
    && textareaRef.current?.value === value && draftKeyRef.current === draftKey
    && attachedImagesRef.current === attachedImages && attachedReferencesRef.current === attachedReferences;

  const handleInput = useCallback(() => {
    invalidateSnapshot();
    pendingPasteRef.current = null;
    const ta = textareaRef.current;
    if (!ta) return;
    autoGrowTextarea(ta);
  }, [invalidateSnapshot, pendingPasteRef, textareaRef]);

  const handlePaste = useCallback((e: React.ClipboardEvent<HTMLTextAreaElement>) => pasteIntoComposer(e, {
    compact,
    processImageFiles,
    onAttachFiles,
    pendingPasteRef,
    valueRef,
    setValue,
    setHistoryMenuOpen,
    updateAtQuery,
    updateHashQuery,
  }), [compact, processImageFiles, onAttachFiles, updateAtQuery, updateHashQuery, pendingPasteRef, setHistoryMenuOpen, setValue, valueRef]);

  useEffect(() => {
    if (slashQuery === null) {
      slashCommandsRequestedRef.current = false;
      return;
    }
    if (!slashCommandsRequestedRef.current && onLoadSlashCommands) {
      slashCommandsRequestedRef.current = true;
      Promise.resolve(onLoadSlashCommands()).catch(() => {
        slashCommandsRequestedRef.current = false;
      });
    }
  }, [slashQuery, onLoadSlashCommands, slashCommandsRequestedRef]);

  // Lazy-load skill dormancy (disable-model-invocation) each time the slash
  // palette opens, so toggles made in the skills panel are reflected on the
  // next open. Failures degrade silently to the unannotated palette.
  useEffect(() => {
    if (!slashTokenOpen || !cwd) return;
    const requestCwd = cwd;
    let cancelled = false;
    setSkillDormancyState({ cwd: requestCwd, values: {} });
    fetch(`/api/skills?cwd=${encodeURIComponent(requestCwd)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`skills fetch failed: ${res.status}`);
        return res.json() as Promise<Partial<SkillsResponse>>;
      })
      .then((data) => {
        if (cancelled) return;
        const dormancy: Record<string, boolean> = {};
        for (const skill of data.skills ?? []) dormancy[skill.name] = skill.disableModelInvocation;
        setSkillDormancyState({ cwd: requestCwd, values: dormancy });
      })
      .catch(() => {
        if (!cancelled) setSkillDormancyState({ cwd: requestCwd, values: {} });
      });
    return () => {
      cancelled = true;
    };
  }, [slashTokenOpen, cwd, setSkillDormancyState]);

  useEffect(() => {
    slashItemRefs.current.length = displayedSlashCommands.length;
  }, [displayedSlashCommands.length, slashItemRefs]);

  useEffect(() => {
    if (!slashMenuOpen || extensionUiOpen) return;
    slashItemRefs.current[slashActiveIndex]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [slashActiveIndex, slashMenuOpen, extensionUiOpen, slashItemRefs]);

  // extensionUiOpen too: the menu mounts again once an extension's dialog closes.
  useLayoutEffect(() => {
    if (!slashMenuOpen || slashQuery === null || extensionUiOpen) {
      setSlashMenuMaxHeight(null);
      return;
    }
    const menu = slashMenuRef.current;
    if (!menu) return;
    return subscribeUpwardMenuMaxHeight(menu, (nextHeight) => {
      setSlashMenuMaxHeight((current) => current === nextHeight ? current : nextHeight);
    });
  }, [slashMenuOpen, slashQuery, extensionUiOpen, setSlashMenuMaxHeight, slashMenuRef]);

  useLayoutEffect(() => {
    if (!atMenuOpen || atQuery === null || extensionUiOpen) {
      setAtMenuMaxHeight(null);
      return;
    }
    const menu = atMenuRef.current;
    if (!menu) return;
    return subscribeUpwardMenuMaxHeight(menu, (nextHeight) => {
      setAtMenuMaxHeight((current) => current === nextHeight ? current : nextHeight);
    });
  }, [atMenuOpen, atQuery, extensionUiOpen, atMenuRef, setAtMenuMaxHeight]);

  // Build model options: prefer modelList (has provider info), fallback to modelNames
  const modelOptions: ModelSelectorOption[] = (() => {
    if (modelList && modelList.length > 0) {
      return modelList.map((m) => ({ provider: m.provider, providerName: m.providerName, modelId: m.id, name: m.name }));
    }
    return Object.entries(modelNames ?? {}).map(([modelId, name]) => ({
      provider: model?.provider ?? "unknown",
      modelId,
      name,
    }));
  })();

  return {
    currentRevision, revision, invalidateSnapshot, attachments, isCurrent, handleInput, handlePaste,
    modelOptions,
  };
}

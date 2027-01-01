import React, { useCallback, useEffect } from "react";
import { clearDraft, getDraft, setDraft } from "@web/storage/draft-store";
import { MAX_ATTACHED_IMAGE_BYTES, MAX_ATTACHED_IMAGES } from "@pi-web-desktop/session-content/image-attachments";
import { referenceTitle, type SessionReferenceTarget } from "@web/storage/session-reference-target";
import { formatShortRelativeTime } from "@pi-web-desktop/i18n/format";
import {
  attachPickedFiles,
  readImageFile,
  imageToDraftImage,
  draftImagesToAttachedImages,
  revokeImagePreview,
} from "@web/chat/composer/composer-images";
import type { Props } from "./composer-types";
import type { useComposerControls } from "./useComposerControls";
import type { useComposerDraft } from "./useComposerDraft";
import type { useCompletionState } from "./useCompletionState";

export function useComposerAttachments({ props, controls, draft, completion }: {
  props: Props;
  controls: ReturnType<typeof useComposerControls>;
  draft: ReturnType<typeof useComposerDraft>;
  completion: ReturnType<typeof useCompletionState>;
}) {
  const { draftKey, onAttachFiles, compact = false } = props;
  const { locale } = controls;
  const {
    value, setValue, attachedImages, setAttachedImages, attachedReferences, setAttachedReferences, textareaRef,
    draftKeyRef, valueRef, attachedImagesRef, attachedReferencesRef, pendingImageCountRef,
  } = draft;
  const {
    setArgumentCompletions, setAtQuery, setHashQuery, setHistoryMenuOpen, argumentCompletionRequestRef,
    argumentCompletionAbortRef, argumentCompletionSnapshotRef, argumentCompletionRequestSnapshotRef,
    argumentCompletionSuppressedRef,
  } = completion;

  const processImageFiles = useCallback(async (files: File[]) => {
    if (compact) return;
    const remaining = Math.max(
      0,
      MAX_ATTACHED_IMAGES - attachedImagesRef.current.length - pendingImageCountRef.current,
    );
    const imageFiles = files
      .filter((f) => f.type.startsWith("image/") && f.size <= MAX_ATTACHED_IMAGE_BYTES)
      .slice(0, remaining);
    if (!imageFiles.length) return;
    pendingImageCountRef.current += imageFiles.length;
    try {
      const newImages = await Promise.all(
        imageFiles.map(async (file) => ({
          ...await readImageFile(file, file.type),
          previewUrl: URL.createObjectURL(file),
        }))
      );
      setAttachedImages((prev) => {
        const accepted = newImages.slice(0, Math.max(0, MAX_ATTACHED_IMAGES - prev.length));
        newImages.slice(accepted.length).forEach(revokeImagePreview);
        const next = [...prev, ...accepted];
        attachedImagesRef.current = next;
        return next;
      });
    } finally {
      pendingImageCountRef.current -= imageFiles.length;
    }
  }, [compact, attachedImagesRef, pendingImageCountRef, setAttachedImages]);

  const handleFilePick = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    attachPickedFiles(e.target, onAttachFiles, processImageFiles);
  }, [onAttachFiles, processImageFiles]);

  const removeImage = useCallback((index: number) => {
    setAttachedImages((prev) => {
      const next = [...prev];
      const [removed] = next.splice(index, 1);
      if (removed) revokeImagePreview(removed);
      attachedImagesRef.current = next;
      return next;
    });
  }, [attachedImagesRef, setAttachedImages]);

  const removeSessionReference = useCallback((id: string) => {
    setAttachedReferences((prev) => {
      const next = prev.filter((reference) => reference.id !== id);
      attachedReferencesRef.current = next;
      return next;
    });
  }, [attachedReferencesRef, setAttachedReferences]);

  // A chip's tooltip: the project folder and when the session last changed,
  // the two facts a title alone does not tell.
  const referenceTooltip = useCallback((reference: SessionReferenceTarget) => {
    const project = reference.cwd ? reference.cwd.split(/[\\/]/).pop() ?? "" : "";
    const updated = reference.modified
      ? formatShortRelativeTime(reference.modified, locale, new Date())
      : "";
    return [project, updated].filter(Boolean).join(" · ") || referenceTitle(reference);
  }, [locale]);

  const clearImages = useCallback(() => {
    attachedImagesRef.current = [];
    setAttachedImages((prev) => {
      prev.forEach(revokeImagePreview);
      return [];
    });
  }, [attachedImagesRef, setAttachedImages]);

  const clearInput = useCallback(() => {
    argumentCompletionRequestRef.current += 1;
    argumentCompletionAbortRef.current?.abort();
    argumentCompletionAbortRef.current = null;
    argumentCompletionRequestSnapshotRef.current = null;
    argumentCompletionSnapshotRef.current = null;
    argumentCompletionSuppressedRef.current = null;
    setArgumentCompletions([]);
    valueRef.current = "";
    setValue("");
    setAtQuery(null);
    setHashQuery(null);
    setHistoryMenuOpen(false);
    if (draftKey) clearDraft(draftKey);
    if (draftKeyRef.current && draftKeyRef.current !== draftKey) clearDraft(draftKeyRef.current);
    clearImages();
    attachedReferencesRef.current = [];
    setAttachedReferences([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  }, [clearImages, draftKey, argumentCompletionAbortRef, argumentCompletionRequestRef, argumentCompletionRequestSnapshotRef, argumentCompletionSnapshotRef, argumentCompletionSuppressedRef, attachedReferencesRef, draftKeyRef, setArgumentCompletions, setAtQuery, setAttachedReferences, setHashQuery, setHistoryMenuOpen, setValue, textareaRef, valueRef]);

  useEffect(() => {
    if (!draftKey || draftKeyRef.current !== draftKey) return;
    setDraft(draftKey, {
      value,
      images: attachedImages.map(imageToDraftImage),
      references: attachedReferences,
    });
  }, [attachedImages, attachedReferences, draftKey, value, draftKeyRef]);

  useEffect(() => {
    const previousDraftKey = draftKeyRef.current;
    if (previousDraftKey === draftKey) return;

    if (previousDraftKey) {
      setDraft(previousDraftKey, {
        value: valueRef.current,
        images: attachedImagesRef.current.map(imageToDraftImage),
      });
    }

    const draft = draftKey ? getDraft(draftKey) : null;
    draftKeyRef.current = draftKey;
    argumentCompletionRequestRef.current += 1;
    argumentCompletionAbortRef.current?.abort();
    argumentCompletionAbortRef.current = null;
    argumentCompletionRequestSnapshotRef.current = null;
    argumentCompletionSnapshotRef.current = null;
    argumentCompletionSuppressedRef.current = null;
    setArgumentCompletions([]);
    const nextValue = draft?.value ?? "";
    const nextImages = draftImagesToAttachedImages(draft?.images);
    const nextReferences = draft?.references ?? [];
    valueRef.current = nextValue;
    attachedImagesRef.current = nextImages;
    attachedReferencesRef.current = nextReferences;
    setValue(nextValue);
    setAttachedReferences(nextReferences);
    setAtQuery(null);
    setHashQuery(null);
    setHistoryMenuOpen(false);
    setAttachedImages((prev) => {
      prev.forEach(revokeImagePreview);
      return nextImages;
    });
  }, [draftKey, argumentCompletionAbortRef, argumentCompletionRequestRef, argumentCompletionRequestSnapshotRef, argumentCompletionSnapshotRef, argumentCompletionSuppressedRef, attachedImagesRef, attachedReferencesRef, draftKeyRef, setArgumentCompletions, setAtQuery, setAttachedImages, setAttachedReferences, setHashQuery, setHistoryMenuOpen, setValue, valueRef]);

  return {
    processImageFiles, clearInput, handleFilePick, removeImage, removeSessionReference, referenceTooltip,
  };
}

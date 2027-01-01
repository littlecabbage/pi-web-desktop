import { useEffect, useRef, useState } from "react";
import { getDraft } from "@web/storage/draft-store";
import type { SessionReferenceTarget } from "@web/storage/session-reference-target";
import { draftImagesToAttachedImages, revokeImagePreview, type AttachedImage } from "@web/chat/composer/composer-images";
import type { Props } from "./composer-types";

export function useComposerDraft(props: Props) {
  const { draftKey } = props;

  const [value, setValue] = useState(() => (draftKey ? getDraft(draftKey)?.value ?? "" : ""));
  const [attachedImages, setAttachedImages] = useState<AttachedImage[]>(() => (
    draftKey ? draftImagesToAttachedImages(getDraft(draftKey)?.images) : []
  ));
  // Quoted sessions show as chips beside the images; their `[title](#session:id)`
  // tokens are written into the message only when it is sent (#1716).
  const [attachedReferences, setAttachedReferences] = useState<SessionReferenceTarget[]>(() => (
    draftKey ? getDraft(draftKey)?.references ?? [] : []
  ));
  const trimmedValue = value.trimStart();
  const bashMode = attachedImages.length === 0 && attachedReferences.length === 0 && trimmedValue.startsWith("!");
  const bashExcluded = bashMode && trimmedValue.startsWith("!!");
  const [imageWarningDismissed, setImageWarningDismissed] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [composerHost, setComposerHost] = useState<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isComposingRef = useRef(false);
  const lastCompositionEndAtRef = useRef(0);
  const pendingPasteRef = useRef<object | null>(null);
  const draftKeyRef = useRef(draftKey);
  const valueRef = useRef(value);
  const attachedImagesRef = useRef(attachedImages);
  const attachedReferencesRef = useRef(attachedReferences);
  const pendingImageCountRef = useRef(0);
  valueRef.current = value;
  attachedImagesRef.current = attachedImages;
  attachedReferencesRef.current = attachedReferences;

  useEffect(() => {
    return () => {
      attachedImagesRef.current.forEach(revokeImagePreview);
    };
  }, []);

  return {
    value, textareaRef, isComposingRef, setValue, attachedImages, setAttachedImages, attachedReferences,
    setAttachedReferences, draftKeyRef, valueRef, attachedImagesRef, attachedReferencesRef,
    pendingImageCountRef, imageWarningDismissed, setImageWarningDismissed, lastCompositionEndAtRef,
    pendingPasteRef, bashMode, bashExcluded, composerHost, setComposerHost, fileInputRef,
  };
}

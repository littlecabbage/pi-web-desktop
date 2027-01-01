import { droppedItems } from "@web/platform/input/dropped-items";
import { useState, useCallback, useRef } from "react";
import type { DroppedItem } from "@web/client/file-upload-client";
import { readSessionDrag, SESSION_DRAG_MIME } from "@web/sessions/catalog/session-drag";
import { FILE_ENTRY_DRAG_MIME, readFileEntryMention } from "@web/client/file-manage-client";
import type { SessionReferenceTarget } from "@web/storage/session-reference-target";

/** What a drag carries: a dragged sidebar row, an explorer row, or files and folders. */
function draggedKind(e: React.DragEvent): "session" | "entry" | "files" | null {
  if (e.dataTransfer.types.includes(SESSION_DRAG_MIME)) return "session";
  if (e.dataTransfer.types.includes(FILE_ENTRY_DRAG_MIME)) return "entry";
  return Array.from(e.dataTransfer.items).some((item) => item.kind === "file") ? "files" : null;
}

export function useDragDrop(onDrop: (items: DroppedItem[], session?: SessionReferenceTarget, mention?: string) => void) {
  const [isDragOver, setIsDragOver] = useState(false);
  const counterRef = useRef(0);

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    if (!draggedKind(e)) return;
    e.preventDefault();
    counterRef.current += 1;
    setIsDragOver(true);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    if (!draggedKind(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }, []);

  const handleDragLeave = useCallback(() => {
    counterRef.current -= 1;
    if (counterRef.current <= 0) {
      counterRef.current = 0;
      setIsDragOver(false);
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    counterRef.current = 0;
    setIsDragOver(false);
    // A dragged session row quotes that session, an explorer row mentions its
    // file; anything else is files.
    const session = readSessionDrag(e.dataTransfer);
    const mention = session ? null : readFileEntryMention(e.dataTransfer);
    onDrop(session || mention ? [] : droppedItems(e.dataTransfer), session ?? undefined, mention ?? undefined);
  }, [onDrop]);

  return { isDragOver, handleDragEnter, handleDragOver, handleDragLeave, handleDrop };
}

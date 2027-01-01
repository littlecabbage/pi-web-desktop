import { useCallback, useMemo } from "react";
import type { DroppedItem } from "@web/client/file-upload-client";
import { attachFilesToChat, dropIntoChat, type ChatDropTarget } from "@web/chat/composer/chat-drop";
import type { SessionReferenceTarget } from "@web/storage/session-reference-target";
import { useDragDrop } from "@web/chat/composer/useDragDrop";
import type { Props } from "../chat-types";
import type { useChatSession } from "../useChatSession";

export function useChatUploads(props: Props, chatSession: ReturnType<typeof useChatSession>) {
  const { session, newSessionCwd, chatInputRef, onFilesUploaded } = props;
  const { t } = chatSession;
  const {
    feedback: { addNotice },
  } = chatSession.agent;

  // Images attach to the prompt; other files and folders are uploaded into the
  // working directory and mentioned (apps/web/src/chat/composer/chat-drop.ts). The composer's attach
  // button takes the same path, for phones that cannot drop files.
  const dropTarget = useMemo<ChatDropTarget>(() => ({
    cwd: session?.cwd ?? newSessionCwd,
    composerRef: chatInputRef,
    addNotice,
    t,
    onFilesUploaded,
  }), [addNotice, chatInputRef, newSessionCwd, onFilesUploaded, session?.cwd, t]);

  const onDrop = useCallback((items: DroppedItem[], session?: SessionReferenceTarget, mention?: string) => {
    dropIntoChat(items, dropTarget, session, mention);
  }, [dropTarget]);

  const onAttachFiles = useCallback((files: File[]) => {
    attachFilesToChat(files, dropTarget);
  }, [dropTarget]);

  const { isDragOver, handleDragEnter, handleDragOver, handleDragLeave, handleDrop } = useDragDrop(onDrop);

  return { onAttachFiles, isDragOver, handleDragEnter, handleDragOver, handleDragLeave, handleDrop };
}

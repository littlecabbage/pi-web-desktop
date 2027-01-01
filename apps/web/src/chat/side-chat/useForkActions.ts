import { registerAbortHandler } from "@web/platform/useKeyboardShortcuts";
import { useCallback, useEffect, useRef, useState } from "react";
import type { UserMessage } from "@pi-web-desktop/session-content/types";
import { getUserMessageDraftImages, getUserMessageText } from "@web/chat/composer/composer-images";
import { errorMessage } from "@pi-web-desktop/contracts/errors";
import type { Props } from "../chat-types";
import type { useChatSession } from "../useChatSession";
import type { useExtensionPanels } from "../extensions/useExtensionPanels";

export function useForkActions(
  props: Props,
  chatSession: ReturnType<typeof useChatSession>,
  extensionPanels: ReturnType<typeof useExtensionPanels>,
) {
  const { panel = false, chatInputRef, initialPrompt, onInitialPromptConsumed, holdAudio } = props;
  const { completionNotificationsEnabled, playDoneSoundRef, extensionDialogShownRef, sessionBusy } = chatSession;
  const {
    history: { loading, error },
    runtime: { agentRunning },
    navigation: { handleFork, forkIntoCwd, startSideChat },
    prompt: { handleSend, handleAbort },
    feedback: { addNotice },
    extensions: { extensionDialog },
  } = chatSession.agent;
  const { extensionUiWaiting } = extensionPanels;

  // The new session starts with the forked message in its composer, ready to send again or change.
  const forkFromMessage = useCallback((entryId: string, message: UserMessage) => {
    void handleFork(entryId, { value: getUserMessageText(message), images: getUserMessageDraftImages(message) });
  }, [handleFork]);
  // While this session's run is under way its chime may come with the phone
  // locked, where a suspended context cannot start again (#1157).
  useEffect(() => {
    if (!agentRunning || !holdAudio) return;
    return holdAudio();
  }, [agentRunning, holdAudio]);
  // The folder picker of the missing-folder banner's Fork, and its refusal.
  const [forkPickerOpen, setForkPickerOpen] = useState(false);
  const [forkPickerBusy, setForkPickerBusy] = useState(false);
  const [forkPickerError, setForkPickerError] = useState<string | null>(null);
  const openForkPicker = useCallback(() => {
    setForkPickerError(null);
    setForkPickerOpen(true);
  }, []);
  const handleForkPick = useCallback(async (cwd: string) => {
    setForkPickerError(null);
    setForkPickerBusy(true);
    const error = await forkIntoCwd(cwd);
    setForkPickerBusy(false);
    if (error) setForkPickerError(error);
    else setForkPickerOpen(false);
  }, [forkIntoCwd]);

  // The composer's Side chat button: its draft goes back on a refusal, as a failed send's does.
  const askInSideChat = useCallback(async (message: string) => {
    let refusal: string | null;
    try {
      refusal = await startSideChat(message);
    } catch (error) {
      refusal = errorMessage(error);
    }
    if (!refusal) return;
    chatInputRef?.current?.restoreSubmission(message);
    addNotice({ type: "error", message: refusal });
  }, [addNotice, chatInputRef, startSideChat]);

  const initialPromptSentRef = useRef(false);
  useEffect(() => {
    if (loading || error || !initialPrompt || initialPromptSentRef.current) return;
    initialPromptSentRef.current = true;
    onInitialPromptConsumed?.();
    void handleSend(initialPrompt);
  }, [initialPrompt, loading, error, handleSend, onInitialPromptConsumed]);

  // One sound when a dialog appears with none on screen. A dialog queued behind
  // another one surfaces the moment the user answers that one, so it stays quiet.
  useEffect(() => {
    const surfaced = Boolean(extensionDialog) && !extensionDialogShownRef.current;
    extensionDialogShownRef.current = Boolean(extensionDialog);
    if (!completionNotificationsEnabled || !surfaced) return;
    playDoneSoundRef.current();
  }, [completionNotificationsEnabled, extensionDialog, extensionDialogShownRef, playDoneSoundRef]);

  // Register the abort handler for the global Esc shortcut
  useEffect(() => {
    if (!panel) registerAbortHandler(sessionBusy && !extensionUiWaiting ? handleAbort : null);
  }, [panel, sessionBusy, extensionUiWaiting, handleAbort]);

  return {
    openForkPicker, askInSideChat, forkFromMessage, forkPickerOpen, setForkPickerOpen, forkPickerBusy,
    forkPickerError, setForkPickerError, handleForkPick,
  };
}

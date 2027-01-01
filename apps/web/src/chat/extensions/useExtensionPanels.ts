import { useEffect, useMemo, useRef, useState } from "react";
import { createLongLivedUiFeed } from "@web/chat/extensions/long-lived-ui-feed";
import type { Props } from "../chat-types";
import type { useChatSession } from "../useChatSession";

export function useExtensionPanels(props: Props, chatSession: ReturnType<typeof useChatSession>) {
  const { panel = false, onLongLivedUiFeed } = props;
  const {
    runtime: { commandSessionId },
    extensions: { extensionDialog, waitingCustomUis, longLivedCustomUis, sendExtensionCustomInput },
    cards: { webCardWaits, webCardFallbacks, answerWebCard, messageWebCard, fallBackWebCard },
  } = chatSession.agent;

  // An extension's dialog, panel or claimed web card waits on the person. In pi's TUI it holds the
  // keys meanwhile, so Esc is its own (cancel, or a long-lived component's own use) and never
  // reaches the editor's interrupt. Esc outside it here stops nothing; Stop still does.
  // A long-lived UI opens in a right-panel tab beside the main chat; a panel chat has no
  // panel of its own, so it shows them in the floating extension panel after the waiting ones.
  const floatingCustomUis = useMemo(
    () => panel ? [...waitingCustomUis, ...longLivedCustomUis] : waitingCustomUis,
    [panel, waitingCustomUis, longLivedCustomUis],
  );
  const extensionCustomUi = floatingCustomUis[0] ?? null;
  const waitingExtensionCustomUiCount = Math.max(0, floatingCustomUis.length - 1);
  const customUiHandlersRef = useRef({ input: sendExtensionCustomInput, answer: answerWebCard, message: messageWebCard, fallBack: fallBackWebCard });
  customUiHandlersRef.current = { input: sendExtensionCustomInput, answer: answerWebCard, message: messageWebCard, fallBack: fallBackWebCard };
  const [longLivedUiFeed] = useState(() => createLongLivedUiFeed({
    input: (request, data) => customUiHandlersRef.current.input(request, data),
    answer: (requestId, value) => customUiHandlersRef.current.answer(requestId, value),
    message: (requestId, message) => customUiHandlersRef.current.message(requestId, message),
    fallBack: (requestId) => customUiHandlersRef.current.fallBack(requestId),
  }));
  useEffect(() => {
    if (!panel) longLivedUiFeed.set(longLivedCustomUis);
  }, [panel, longLivedUiFeed, longLivedCustomUis]);
  useEffect(() => {
    if (!panel) longLivedUiFeed.setCards({ sessionId: commandSessionId, fallbacks: webCardFallbacks });
  }, [panel, longLivedUiFeed, commandSessionId, webCardFallbacks]);
  useEffect(() => {
    if (panel || !onLongLivedUiFeed) return;
    onLongLivedUiFeed(longLivedUiFeed);
    return () => onLongLivedUiFeed(null);
  }, [panel, longLivedUiFeed, onLongLivedUiFeed]);
  const extensionUiWaiting = Boolean(extensionDialog || extensionCustomUi || webCardWaits.size > 0);

  return { extensionUiWaiting, extensionCustomUi, waitingExtensionCustomUiCount };
}

import { useMemo } from "react";
import type { WebCardContextValue } from "@web/chat/extensions/web-card-context";
import { useWebCards } from "@web/sessions/extensions/useWebCards";
import type { Props } from "../chat-types";
import type { useChatSession } from "../useChatSession";

export function useCardContext(props: Props, chatSession: ReturnType<typeof useChatSession>) {
  const { session, newSessionCwd } = props;
  const {
    cards: { webCardWaits, webCardsRevision, answerWebCard, fallBackWebCard },
  } = chatSession.agent;

  const messageCwd = session?.cwd ?? newSessionCwd ?? undefined;
  const webCardSessionId = session?.id;
  const webCards = useWebCards(webCardSessionId, messageCwd, webCardsRevision);
  const webCardContext = useMemo<WebCardContextValue | null>(() => (
    webCardSessionId && messageCwd && webCards.size > 0
      ? { sessionId: webCardSessionId, cwd: messageCwd, cards: webCards, waits: webCardWaits, answer: answerWebCard, fallBack: fallBackWebCard }
      : null
  ), [answerWebCard, fallBackWebCard, messageCwd, webCardSessionId, webCardWaits, webCards]);

  return { messageCwd, webCardContext };
}

import { useCallback, useEffect, useState } from "react";
import { lastSeenNoModels, recordModelAvailability, showsModelOnboarding } from "@web/models/onboarding/model-onboarding";
import { minimapHasRows, useMessageRefs } from "../navigation/ChatMinimap";
import { useScrollbarVisibility } from "@/hooks/useScrollbarVisibility";
import type { Props } from "../chat-types";
import type { useChatSession } from "../useChatSession";
import type { useTranscriptHistory } from "./useTranscriptHistory";
import type { useDisplayedTurns } from "./useDisplayedTurns";

export function useTranscriptOverview({ props, chatSession, historyView, turns }: {
  props: Props;
  chatSession: ReturnType<typeof useChatSession>;
  historyView: ReturnType<typeof useTranscriptHistory>;
  turns: ReturnType<typeof useDisplayedTurns>;
}) {
  const { session, onOpenSettings } = props;
  const { toolbarFeed, scrollContainerRef, isStreaming, sessionBusy } = chatSession;
  const {
    history: { messages, earlierTurnCount },
    runtime: { isNew },
    model: { modelList, modelsListed, modelError },
    navigation: { missingCwd },
  } = chatSession.agent;
  const { setVisibleCount, sideHistory } = historyView;
  const { turnAnchors, turnRefCount } = turns;

  const messageRefs = useMessageRefs(turnRefCount);
  const revealHistoryForMinimap = useCallback(() => {
    setVisibleCount((current) => Math.max(current, messages.length * 2));
  }, [messages.length, setVisibleCount]);
  const visibleEarlierTurnCount = sideHistory.collapsed ? 0 : earlierTurnCount;
  const hasTurns = minimapHasRows(turnAnchors.filter(Boolean).length, visibleEarlierTurnCount);
  useEffect(() => {
    toolbarFeed.set({ hasTurns });
  }, [hasTurns, toolbarFeed]);

  const isEmptyNew = isNew && messages.length === 0 && !isStreaming && !sessionBusy;
  // While no model is available the fresh page is "Get started" at its model step, in place of the
  // brand and composer. Until this folder's list answers, the page's last answer stands in, so a
  // user with no model never sees the composer flash before the providers.
  const [expectsNoModels] = useState(lastSeenNoModels);
  const noModelsListed = showsModelOnboarding({ modelsListed, modelCount: modelList.length, modelError, missingCwd });
  useEffect(() => {
    if (modelsListed) recordModelAvailability(noModelsListed);
  }, [modelsListed, noModelsListed]);
  const offerProviders = isEmptyNew && Boolean(onOpenSettings) && showsModelOnboarding({
    modelsListed, modelCount: modelList.length, modelError, missingCwd, expectsNone: expectsNoModels,
  });
  useScrollbarVisibility(scrollContainerRef, Boolean(session?.id) || !isEmptyNew);

  return { isEmptyNew, offerProviders, messageRefs, revealHistoryForMinimap, visibleEarlierTurnCount };
}

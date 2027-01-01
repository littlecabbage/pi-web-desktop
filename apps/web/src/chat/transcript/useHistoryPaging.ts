import { useEffect, useLayoutEffect } from "react";
import { onHistorySentinel, restoreScrollAnchor } from "@web/sessions/history/chat-lazy-load";
import type { Props } from "../chat-types";
import type { useChatSession } from "../useChatSession";
import type { useTranscriptHistory } from "./useTranscriptHistory";

export function useHistoryPaging(
  props: Props,
  chatSession: ReturnType<typeof useChatSession>,
  historyView: ReturnType<typeof useTranscriptHistory>,
) {
  const { session } = props;
  const { scrollContainerRef } = chatSession;
  const {
    history: { messages, historyCursor, hasEarlierMessages },
    runtime: { sessionIdRef },
  } = chatSession.agent;
  const {
    visibleCount, setVisibleCount, sentinel, transcriptRowsRef, scrollAnchorRef, captureAnchor,
    showSideContext, sideHistory, loadingOlderRef, requestedCursorRef, loadOlderPage,
  } = historyView;

  // IntersectionObserver on the sentinel div at the top of the message list.
  // When it becomes visible, load the next page of older messages.
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!sentinel || !container) return;
    const observer = new IntersectionObserver(
      (entries) => onHistorySentinel(entries, {
        loadingOlderRef,
        captureScrollAnchor: captureAnchor,
        requestedCursorRef,
        hasEarlierMessages: hasEarlierMessages && !sideHistory.collapsed,
        historyCursor,
        sessionId: () => session?.id ?? sessionIdRef.current,
        setVisibleCount,
        loadOlderPage,
      }),
      { root: container, threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [sentinel, visibleCount, historyCursor, hasEarlierMessages, sideHistory.collapsed, session, loadOlderPage, sessionIdRef, scrollContainerRef, captureAnchor, loadingOlderRef, requestedCursorRef, setVisibleCount]);

  // Keep the rendered window at least as large as what's loaded, so prepended
  // (older) pages stay visible instead of being sliced off the top. A layout
  // effect: passive, the browser would paint the page standing at the top for a
  // frame before the restore below pulled it back.
  useLayoutEffect(() => {
    setVisibleCount((current) => Math.max(current, messages.length));
  }, [messages.length, setVisibleCount]);

  // A page landing (the cursor moves) or the window widening puts the reader
  // back where they were, before paint: moving the scroll after the rows above
  // them have been painted is the jump itself. The landing itself must restore,
  // not only the window's growth: a window wider than the loaded messages lands
  // pages without growing. A landing whose rows are still sliced off widens the
  // window in the next commit, so the anchor stays until it does.
  const windowHoldsLoaded = visibleCount >= messages.length;
  useLayoutEffect(() => {
    const anchor = scrollAnchorRef.current;
    if (!anchor) return;
    const container = scrollContainerRef.current;
    const rows = transcriptRowsRef.current;
    if (!container || !rows) return;
    restoreScrollAnchor(container, rows, anchor);
    if (windowHoldsLoaded) scrollAnchorRef.current = null;
  }, [historyCursor, visibleCount, showSideContext, windowHoldsLoaded, scrollContainerRef, scrollAnchorRef, transcriptRowsRef]);

  // While a page is in flight, follow the reader's own scrolling: note the row
  // they are on now, so the landing holds that one and not the row that was at
  // the top when the sentinel showed. Keyed on the sentinel (present whenever a
  // landing can be pending), so the listener attaches once its container has
  // rendered.
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const track = () => {
      if (scrollAnchorRef.current) captureAnchor();
    };
    container.addEventListener("scroll", track, { passive: true });
    return () => container.removeEventListener("scroll", track);
  }, [sentinel, scrollContainerRef, session?.id, captureAnchor, scrollAnchorRef]);
  // A pending anchor belongs to the session whose page was in flight.
  useEffect(() => {
    scrollAnchorRef.current = null;
  }, [session?.id, scrollAnchorRef]);
}

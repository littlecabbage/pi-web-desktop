import { useLayoutEffect, useRef } from "react";
import { useTurnRail } from "@web/component-host/ComponentHost";
import type { Props } from "../chat-types";
import type { useChatSession } from "../useChatSession";
import type { useTranscriptOverview } from "../transcript/useTranscriptOverview";

const CHAT_MINIMAP_WIDTH = 36;

export function useRailLayout(
  props: Props,
  chatSession: ReturnType<typeof useChatSession>,
  overview: ReturnType<typeof useTranscriptOverview>,
) {
  const { fileActive = false } = props;
  const { isMobile, scrollContainerRef } = chatSession;
  const {
    history: { loading, error },
  } = chatSession.agent;
  const { isEmptyNew } = overview;

  // The transcript reserves its scrollbar's room on the right (scrollbar-gutter:
  // stable), so its column centres in a box that much narrower than the
  // composer's. Its width depends on the browser (Chromium's styled 10px, 6px
  // on a coarse pointer, Firefox's native one, which zoom resizes, none for an
  // overlay scrollbar), so it is measured into --chat-scrollbar for the
  // composer and the scroll-to-bottom button to centre on the same box (#1991).
  // The container has no side padding or border: its border box less its
  // content box is the gutter, fractional where zoom makes it so.
  const chatRootRef = useRef<HTMLDivElement | null>(null);
  const transcriptShown = !loading && !error && !isEmptyNew;
  const turnRail = useTurnRail();
  // A file can cover an existing transcript. A fresh composer has no transcript
  // and centres in the full pane, with neither a rail nor a scrollbar gutter.
  const desktopRail = transcriptShown && !isMobile ? turnRail : undefined;
  const railWidth = desktopRail ? CHAT_MINIMAP_WIDTH : 0;
  const rail = fileActive ? undefined : desktopRail;
  useLayoutEffect(() => {
    const root = chatRootRef.current;
    const container = scrollContainerRef.current;
    if (!transcriptShown || !root || !container || typeof ResizeObserver === "undefined") return;
    let width: string | null = null;
    const observer = new ResizeObserver(([entry]) => {
      const border = entry?.borderBoxSize?.[0]?.inlineSize;
      const content = entry?.contentBoxSize?.[0]?.inlineSize;
      // A hidden tab has no box to measure; keep the last width.
      if (!border || content === undefined) return;
      const next = `${Math.max(0, border - content)}px`;
      if (next === width) return;
      width = next;
      root.style.setProperty("--chat-scrollbar", next);
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--chat-scrollbar");
    };
  }, [scrollContainerRef, transcriptShown]);

  return { chatRootRef, transcriptShown, desktopRail, railWidth, rail };
}

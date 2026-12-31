"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { EntryLabelIcon } from "@/components/EntryLabel";
import { LockToggle } from "@/components/LockToggle";
import { useI18n } from "@/hooks/useI18n";
import { getUserPreview, type NodeInfo } from "@/hooks/useTurnNavigation";
import { isHiddenCustomMessage } from "@/lib/message-display";
import { loadMinimapPreviewLocked, saveMinimapPreviewLocked } from "@/lib/minimap-preview-lock";
import type { CustomMessage } from "@/lib/types";
import styles from "./TurnNavRail.module.css";
import {
  computeCardTop,
  computeDotLayout,
  extractPlainSnippet,
  findNearestDotIndex,
  formatTurnTime,
  type DotLayout,
} from "./turn-preview-utils";

const PREVIEW_HIDE_DELAY = 220;
const ESTIMATED_CARD_HEIGHT = 116;
const ESTIMATED_EARLIER_CARD_HEIGHT = 44;

interface TurnPreviewCardProps {
  node: NodeInfo;
  turnsBefore: number;
  totalLoaded: number;
  top: number;
  cardRef?: RefObject<HTMLButtonElement | null>;
  onSelect: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export const TurnPreviewCard = memo(function TurnPreviewCard({
  node,
  turnsBefore,
  totalLoaded,
  top,
  cardRef,
  onSelect,
  onMouseEnter,
  onMouseLeave,
}: TurnPreviewCardProps) {
  const { t, locale } = useI18n();
  const hidden = isHiddenCustomMessage(node.targetTurn.userMessage);
  const title = hidden
    ? t("chatMinimap.extensionTurn", {
      type: (node.targetTurn.userMessage as CustomMessage).customType,
    })
    : getUserPreview(node.targetTurn.userMessage);

  const snippet = useMemo(() => {
    const combined = node.targetTurn.assistantPreviews
      .map((preview) => preview.markdown)
      .filter(Boolean)
      .join("\n\n");
    return extractPlainSnippet(combined);
  }, [node.targetTurn.assistantPreviews]);

  const timeLabel = useMemo(
    () => formatTurnTime(node.targetTurn.timestamp, locale),
    [locale, node.targetTurn.timestamp],
  );

  const currentNumber = turnsBefore + node.index + 1;
  const totalNumber = turnsBefore + totalLoaded;

  return (
    <button
      ref={cardRef}
      type="button"
      className={styles.card}
      style={{ top }}
      data-minimap-preview-box=""
      data-minimap-preview-index={node.index}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      onMouseDown={(event) => event.stopPropagation()}
      onMouseMove={(event) => event.stopPropagation()}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div className={styles.cardTitle} dir="auto">
        {title}
      </div>
      {node.targetTurn.labels.length > 0 && (
        <div className={styles.cardLabels}>
          {node.targetTurn.labels.map((label, labelIndex) => (
            <span
              key={labelIndex}
              className={styles.cardLabel}
              data-turn-label=""
              title={t("chat.entryLabel", { label })}
            >
              <EntryLabelIcon size={10} />
              <span dir="auto">{label}</span>
            </span>
          ))}
        </div>
      )}
      {snippet && (
        <div className={styles.cardSnippet} dir="auto">
          {snippet}
        </div>
      )}
      <div className={styles.cardMeta}>
        <span>{t("chatMinimap.turnOf", { current: currentNumber, total: totalNumber })}</span>
        {timeLabel && <span>{timeLabel}</span>}
      </div>
    </button>
  );
});

export interface TurnNavRailProps {
  nodes: NodeInfo[];
  activeIndex: number | null;
  visible: boolean;
  turnsBefore: number;
  scrollContainer: RefObject<HTMLDivElement | null>;
  onSelectTurn: (node: NodeInfo, behavior: ScrollBehavior) => void;
}

export const TurnNavRail = memo(function TurnNavRail({
  nodes,
  activeIndex,
  visible,
  turnsBefore,
  scrollContainer,
  onSelectTurn,
}: TurnNavRailProps) {
  const { t } = useI18n();
  const [railHeight, setRailHeight] = useState(600);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [hoveredEarlier, setHoveredEarlier] = useState(false);
  const [locked, setLocked] = useState(loadMinimapPreviewLocked);
  const [cardHeight, setCardHeight] = useState(ESTIMATED_CARD_HEIGHT);

  const railRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draggingRef = useRef(false);
  const layoutRef = useRef<DotLayout>({
    tops: [],
    pitch: 14,
    fillsHeight: false,
    startY: 16,
  });

  const dotLayout = useMemo(
    () => computeDotLayout(nodes.length, railHeight),
    [nodes.length, railHeight],
  );
  layoutRef.current = dotLayout;

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const updateHeight = () => setRailHeight(el.clientHeight);
    updateHeight();
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [visible]);

  const cancelHide = useCallback(() => {
    if (!hideTimerRef.current) return;
    clearTimeout(hideTimerRef.current);
    hideTimerRef.current = null;
  }, []);

  const scheduleHide = useCallback(() => {
    cancelHide();
    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null;
      setHoveredIndex(null);
      setHoveredEarlier(false);
    }, PREVIEW_HIDE_DELAY);
  }, [cancelHide]);

  useEffect(() => () => cancelHide(), [cancelHide]);

  const toggleLock = useCallback(() => {
    const next = !locked;
    setLocked(next);
    saveMinimapPreviewLocked(next);
    if (next) {
      cancelHide();
      setHoveredIndex(null);
      setHoveredEarlier(false);
    }
  }, [cancelHide, locked]);

  const hoveredNode = hoveredIndex === null ? null : (nodes[hoveredIndex] ?? null);

  useLayoutEffect(() => {
    if (!hoveredNode || !cardRef.current) return;
    const measured = cardRef.current.offsetHeight;
    if (measured > 0 && Math.abs(measured - cardHeight) > 1) {
      setCardHeight(measured);
    }
  }, [cardHeight, hoveredNode]);

  const updateHoverFromPointer = useCallback((clientY: number) => {
    const rail = railRef.current;
    if (!rail) return;
    const rect = rail.getBoundingClientRect();
    const pointerY = clientY - rect.top;
    const layout = layoutRef.current;

    if (turnsBefore > 0) {
      const stubBottom = layout.tops.length > 0 ? layout.tops[0] - 8 : 36;
      if (pointerY <= stubBottom && pointerY >= Math.max(0, stubBottom - 26)) {
        setHoveredEarlier(true);
        setHoveredIndex(null);
        return;
      }
      if (layout.tops.length === 0) {
        setHoveredEarlier(true);
        setHoveredIndex(null);
        return;
      }
    }

    setHoveredEarlier(false);
    setHoveredIndex(findNearestDotIndex(pointerY, layout));
  }, [turnsBefore]);

  const handleMouseMove = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    if (locked) return;
    cancelHide();
    updateHoverFromPointer(event.clientY);
  }, [cancelHide, locked, updateHoverFromPointer]);

  const handleMouseEnter = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    if (locked) return;
    cancelHide();
    updateHoverFromPointer(event.clientY);
  }, [cancelHide, locked, updateHoverFromPointer]);

  const jumpToPointer = useCallback((clientY: number, behavior: ScrollBehavior) => {
    const rail = railRef.current;
    if (!rail) return;
    const rect = rail.getBoundingClientRect();
    const pointerY = clientY - rect.top;
    const layout = layoutRef.current;

    if (turnsBefore > 0 && (nodes.length === 0 || pointerY <= layout.tops[0] - 8)) {
      scrollContainer.current?.scrollTo({ top: 0, behavior });
      return;
    }

    const index = findNearestDotIndex(pointerY, layout);
    const node = index === null ? null : nodes[index];
    if (node) {
      onSelectTurn(node, behavior);
    }
  }, [nodes, onSelectTurn, scrollContainer, turnsBefore]);

  const handleMouseDown = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    if (!visible) return;
    if (event.button !== 0) return;

    draggingRef.current = true;
    if (!locked) {
      cancelHide();
      updateHoverFromPointer(event.clientY);
    }
    jumpToPointer(event.clientY, "smooth");

    const onMove = (moveEvent: MouseEvent) => {
      if (!draggingRef.current) return;
      if (!locked) updateHoverFromPointer(moveEvent.clientY);
      jumpToPointer(moveEvent.clientY, "auto");
    };
    const onUp = () => {
      draggingRef.current = false;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [cancelHide, jumpToPointer, locked, updateHoverFromPointer, visible]);

  const scrollToEarlier = useCallback(() => {
    scrollContainer.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [scrollContainer]);

  if (!visible) return null;

  const stubTop = dotLayout.tops.length > 0 ? Math.max(20, dotLayout.tops[0] - 10) : 28;
  const activeCardTop = hoveredNode && hoveredIndex !== null
    ? computeCardTop(dotLayout.tops[hoveredIndex] ?? 0, cardHeight, railHeight)
    : 0;
  const earlierCardTop = computeCardTop(stubTop - 9, ESTIMATED_EARLIER_CARD_HEIGHT, railHeight);

  return (
    <div
      ref={railRef}
      className={styles.rail}
      onMouseDown={handleMouseDown}
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={scheduleHide}
    >
      {turnsBefore > 0 && (
        <button
          type="button"
          className={styles.earlierStub}
          style={{ top: stubTop }}
          data-minimap-earlier=""
          data-hovered={hoveredEarlier ? "true" : undefined}
          aria-label={t("chatMinimap.earlierTurns", { count: turnsBefore })}
          title={t("chatMinimap.earlierTurns", { count: turnsBefore })}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            scrollToEarlier();
          }}
        />
      )}

      {nodes.map((node, index) => {
        const isActive = activeIndex === node.index;
        const isHovered = !locked && hoveredIndex === index;
        const labelled = node.targetTurn.labels.length > 0;
        return (
          <div
            key={node.index}
            className={styles.dotWrap}
            style={{ top: dotLayout.tops[index] ?? 0 }}
            data-minimap-node-index={node.index}
            data-minimap-node-active={isActive ? "" : undefined}
            data-minimap-node-labelled={labelled ? "" : undefined}
            data-hovered={isHovered ? "true" : undefined}
          >
            <div className={styles.dot} />
          </div>
        );
      })}

      <LockToggle
        locked={locked}
        className={styles.lock}
        data-minimap-lock={locked ? "on" : "off"}
        title={t(locked ? "chatMinimap.unlockPreview" : "chatMinimap.lockPreview")}
        aria-label={t("chatMinimap.lockPreview")}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          toggleLock();
        }}
      />

      {!locked && hoveredEarlier && turnsBefore > 0 && (
        <button
          type="button"
          className={`${styles.card} ${styles.cardEarlier}`}
          style={{ top: earlierCardTop }}
          data-minimap-preview-box=""
          data-minimap-preview-earlier=""
          onMouseEnter={cancelHide}
          onMouseLeave={scheduleHide}
          onMouseDown={(event) => event.stopPropagation()}
          onMouseMove={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            scrollToEarlier();
          }}
        >
          {t("chatMinimap.earlierTurns", { count: turnsBefore })}
        </button>
      )}

      {!locked && hoveredNode && (
        <TurnPreviewCard
          node={hoveredNode}
          turnsBefore={turnsBefore}
          totalLoaded={nodes.length}
          top={activeCardTop}
          cardRef={cardRef}
          onSelect={() => onSelectTurn(hoveredNode, "smooth")}
          onMouseEnter={cancelHide}
          onMouseLeave={scheduleHide}
        />
      )}
    </div>
  );
});

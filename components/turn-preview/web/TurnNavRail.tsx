import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { TurnRailProps } from "@pi-web-desktop/component-sdk/web";
import { EntryLabelIcon } from "@pi-web-desktop/ui/EntryLabelIcon";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import styles from "./TurnNavRail.module.css";
import {
  computeCardTop,
  computeDotLayout,
  extractPlainSnippet,
  findNearestDotIndex,
  formatTurnTime,
} from "./turn-preview-utils";

const PREVIEW_HIDE_DELAY = 220;
const ESTIMATED_CARD_HEIGHT = 116;
const ESTIMATED_EARLIER_CARD_HEIGHT = 44;

interface TurnPreviewCardProps {
  turn: TurnRailProps["turns"][number];
  index: number;
  turnsBefore: number;
  totalLoaded: number;
  top: number;
  cardRef?: RefObject<HTMLButtonElement | null>;
  onSelect: () => void;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
}

export const TurnPreviewCard = memo(function TurnPreviewCard({
  turn,
  index,
  turnsBefore,
  totalLoaded,
  top,
  cardRef,
  onSelect,
  onPointerEnter,
  onPointerLeave,
}: TurnPreviewCardProps) {
  const { t, locale } = useI18n();
  const { title, snippet } = useMemo(() => {
    const { title, replies } = turn.preview();
    return { title, snippet: extractPlainSnippet(replies.filter(Boolean).join("\n\n")) };
  }, [turn]);

  const timeLabel = useMemo(
    () => formatTurnTime(turn.timestamp, locale),
    [locale, turn.timestamp],
  );

  const currentNumber = turnsBefore + index + 1;
  const totalNumber = turnsBefore + totalLoaded;

  return (
    <button
      ref={cardRef}
      type="button"
      className={styles.card}
      style={{ top }}
      data-minimap-preview-box=""
      data-minimap-preview-index={index}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerMove={(event) => event.stopPropagation()}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <div className={styles.cardTitle} dir="auto">
        {title}
      </div>
      {turn.labels.length > 0 && (
        <div className={styles.cardLabels}>
          {turn.labels.map((label, labelIndex) => (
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

export const TurnNavRail = memo(function TurnNavRail({
  turns,
  activeIndex,
  turnsBefore,
  onSelectTurn,
  onEarlier,
}: TurnRailProps) {
  const { t } = useI18n();
  const [railHeight, setRailHeight] = useState(600);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [hoveredEarlier, setHoveredEarlier] = useState(false);
  const [cardHeight, setCardHeight] = useState(ESTIMATED_CARD_HEIGHT);

  const railRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dotLayout = useMemo(
    () => computeDotLayout(turns.length, railHeight, turnsBefore > 0 ? 36 : undefined),
    [turns.length, railHeight, turnsBefore],
  );

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const updateHeight = () => setRailHeight(el.clientHeight);
    updateHeight();
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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

  const hoveredTurn = hoveredIndex === null ? null : (turns[hoveredIndex] ?? null);

  useLayoutEffect(() => {
    if (!hoveredTurn || !cardRef.current) return;
    const measured = cardRef.current.offsetHeight;
    if (measured > 0 && Math.abs(measured - cardHeight) > 1) {
      setCardHeight(measured);
    }
  }, [cardHeight, hoveredTurn]);

  function point(event: React.PointerEvent<HTMLDivElement>, behavior?: ScrollBehavior) {
    cancelHide();
    const y = event.clientY - event.currentTarget.getBoundingClientRect().top;
    const first = dotLayout.tops[0];
    const stubBottom = first === undefined ? 36 : first - 8;
    const earlier = turnsBefore > 0 && y <= stubBottom && y >= stubBottom - 26;
    const index = earlier ? null : findNearestDotIndex(y, dotLayout);
    setHoveredEarlier(earlier);
    setHoveredIndex(index);
    if (behavior && earlier) onEarlier(behavior);
    if (behavior && index !== null) onSelectTurn(index, behavior);
  }

  const stubTop = dotLayout.tops.length > 0 ? Math.max(20, dotLayout.tops[0] - 10) : 28;
  const activeCardTop = hoveredTurn && hoveredIndex !== null
    ? computeCardTop(dotLayout.tops[hoveredIndex] ?? 0, cardHeight, railHeight)
    : 0;
  const earlierCardTop = computeCardTop(stubTop - 9, ESTIMATED_EARLIER_CARD_HEIGHT, railHeight);

  return (
    <div
      ref={railRef}
      className={styles.rail}
      data-turn-rail=""
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        point(event, "smooth");
      }}
      onPointerEnter={event => point(event)}
      onPointerMove={event => point(event, event.currentTarget.hasPointerCapture(event.pointerId) ? "auto" : undefined)}
      onPointerLeave={scheduleHide}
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
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onEarlier("smooth");
          }}
        />
      )}

      {turns.map((turn, index) => {
        const isActive = activeIndex === index;
        const isHovered = hoveredIndex === index;
        const labelled = turn.labels.length > 0;
        return (
          <div
            key={index}
            className={styles.dotWrap}
            style={{ top: dotLayout.tops[index] ?? 0 }}
            data-minimap-node-index={index}
            data-minimap-node-active={isActive ? "" : undefined}
            data-minimap-node-labelled={labelled ? "" : undefined}
            data-hovered={isHovered ? "true" : undefined}
          >
            <div className={styles.dot} />
          </div>
        );
      })}

      {hoveredEarlier && turnsBefore > 0 && (
        <button
          type="button"
          className={`${styles.card} ${styles.cardEarlier}`}
          style={{ top: earlierCardTop }}
          data-minimap-preview-box=""
          data-minimap-preview-earlier=""
          onPointerEnter={cancelHide}
          onPointerLeave={scheduleHide}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerMove={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onEarlier("smooth");
          }}
        >
          {t("chatMinimap.earlierTurns", { count: turnsBefore })}
        </button>
      )}

      {hoveredTurn && hoveredIndex !== null && (
        <TurnPreviewCard
          turn={hoveredTurn}
          index={hoveredIndex}
          turnsBefore={turnsBefore}
          totalLoaded={turns.length}
          top={activeCardTop}
          cardRef={cardRef}
          onSelect={() => onSelectTurn(hoveredIndex, "smooth")}
          onPointerEnter={cancelHide}
          onPointerLeave={scheduleHide}
        />
      )}
    </div>
  );
});

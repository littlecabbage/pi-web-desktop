"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/hooks/useI18n";
import { formatRelativeTime } from "@/lib/i18n/format";
import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import type { GitLogResponse } from "@pi-web-desktop/contracts/git-log";
import type { GitSectionProps } from "@pi-web-desktop/component-sdk/web";
import { BRANCH_COLOR_COUNT, buildGitGraphRows, describeGitRef, type GitGraphRow } from "./git-graph";
import styles from "./git-graph.module.css";

const LANE_SPACING = 12;
const LANE_OFFSET_X = 7;
const ROW_HEIGHT = 44;
const NODE_Y = 16;
const TOOLTIP_GAP = 10;
const VIEWPORT_MARGIN = 12;
const HOVER_DELAY_MS = 100;
const FETCH_LIMIT = 50;

const LANE_COLORS = Array.from({ length: BRANCH_COLOR_COUNT }, (_, i) => `var(--git-branch-${i})`);

function laneX(lane: number): number {
  return LANE_OFFSET_X + lane * LANE_SPACING;
}

function laneColor(index: number): string {
  return LANE_COLORS[((index % BRANCH_COLOR_COUNT) + BRANCH_COLOR_COUNT) % BRANCH_COLOR_COUNT];
}

interface HoveredCommit {
  row: GitGraphRow;
  rect: DOMRect;
}

function CommitTooltip({
  hovered,
  currentBranch,
  now,
}: {
  hovered: HoveredCommit;
  currentBranch: string | null;
  now: Date;
}) {
  const { locale, t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; ready: boolean }>({
    left: VIEWPORT_MARGIN,
    top: hovered.rect.top,
    ready: false,
  });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const tipWidth = el.offsetWidth;
    const tipHeight = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Prefer opening to the left of the right sidebar row so it sits over the workspace.
    let left = hovered.rect.left - tipWidth - TOOLTIP_GAP;
    if (left < VIEWPORT_MARGIN) {
      left = Math.min(hovered.rect.right + TOOLTIP_GAP, vw - tipWidth - VIEWPORT_MARGIN);
    }
    left = Math.max(VIEWPORT_MARGIN, Math.min(left, vw - tipWidth - VIEWPORT_MARGIN));

    let top = hovered.rect.top;
    if (top + tipHeight > vh - VIEWPORT_MARGIN) {
      top = vh - tipHeight - VIEWPORT_MARGIN;
    }
    top = Math.max(VIEWPORT_MARGIN, top);

    setPos({ left, top, ready: true });
  }, [hovered]);

  const { commit, colorIndex } = hovered.row;
  const color = laneColor(colorIndex);
  const date = commit.timestamp > 0 ? new Date(commit.timestamp * 1000) : null;
  const absTime = date
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date)
    : "";
  const relTime = date ? formatRelativeTime(date, locale, now) : "";
  const refs = commit.refs.map((raw) => describeGitRef(raw, currentBranch));

  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      className={`${styles.branchPalette} ${styles.tooltip}`}
      style={{
        left: pos.left,
        top: pos.top,
        opacity: pos.ready ? 1 : 0,
        "--tooltip-branch-color": color,
      } as CSSProperties}
    >
      <div className={styles.tooltipHeader}>
        <span className={styles.tooltipDot} aria-hidden="true" />
        <span className={styles.tooltipHash} title={commit.hash}>{commit.hash}</span>
      </div>
      <div className={styles.tooltipSubject} dir="auto">{commit.subject}</div>
      {commit.body && <div className={styles.tooltipBody} dir="auto">{commit.body}</div>}
      {refs.length > 0 && (
        <div className={styles.tooltipRefs}>
          {refs.map((badge) => (
            <span
              key={badge.raw}
              className={styles.refBadge}
              data-kind={badge.kind}
              style={{ "--ref-color": color } as CSSProperties}
            >
              {badge.label}
            </span>
          ))}
        </div>
      )}
      <div className={styles.tooltipDetails}>
        <div className={styles.tooltipDetailRow}>
          <span className={styles.tooltipAuthor} dir="auto">{commit.author}</span>
          {commit.authorEmail && <span className={styles.tooltipEmail}>{commit.authorEmail}</span>}
        </div>
        {date && (
          <div className={styles.tooltipTime}>
            {absTime}{relTime ? ` · ${relTime}` : ""}
          </div>
        )}
        {commit.parents.length > 0 && (
          <div className={styles.tooltipParents}>
            <span className={styles.tooltipParentsLabel}>{t("files.graphParents")}:</span>
            {commit.parents.map((parent) => (
              <span key={parent}>{parent.slice(0, 7)}</span>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function GitGraph({ cwd, refreshKey, signal }: GitSectionProps & { signal: AbortSignal }) {
  const { locale, t } = useI18n();
  const [data, setData] = useState<GitLogResponse | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [hovered, setHovered] = useState<HoveredCommit | null>(null);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHover = useCallback(() => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHovered(null);
  }, []);

  useEffect(() => {
    if (signal.aborted) return;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    setLoading(true);
    setFailed(false);
    clearHover();
    fetch(`/api/git/log?cwd=${encodeURIComponent(cwd)}&limit=${FETCH_LIMIT}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as GitLogResponse;
      })
      .then((next) => {
        if (!controller.signal.aborted) {
          setData(next);
          setNow(new Date());
          setLoading(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setData(null);
          setFailed(true);
          setLoading(false);
        }
      });
    return () => {
      signal.removeEventListener("abort", abort);
      abort();
    };
  }, [clearHover, cwd, refreshKey, signal]);

  useEffect(() => {
    const handleScroll = () => clearHover();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") clearHover();
    };
    window.addEventListener("scroll", handleScroll, { capture: true, passive: true });
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("keydown", handleKeyDown);
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, [clearHover]);

  const scheduleHover = useCallback((row: GitGraphRow, target: HTMLElement, immediate = false) => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    const show = () => setHovered({ row, rect: target.getBoundingClientRect() });
    if (immediate) show();
    else hoverTimerRef.current = setTimeout(show, HOVER_DELAY_MS);
  }, []);

  const handleCopyHash = useCallback((hash: string, shortHash: string) => {
    if (!navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(hash).then(() => {
      if (signal.aborted) return;
      setCopiedHash(shortHash);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedHash(null), 1500);
    }).catch(() => {});
  }, [signal]);

  const rows = useMemo(() => buildGitGraphRows(data?.commits ?? []), [data?.commits]);
  const maxLane = useMemo(() => rows.reduce((max, row) => Math.max(max, row.maxLane), 0), [rows]);
  const svgWidth = Math.max(18, (maxLane + 1) * LANE_SPACING + 4);

  if (loading && !data) {
    return <div className={styles.state} role="status">{t("files.graphLoading")}</div>;
  }
  if (failed) {
    return <div className={`${styles.state} ${styles.stateError}`} role="status">{t("files.graphFailed")}</div>;
  }
  if (!data?.isGitRepository) {
    return <div className={styles.state} role="status">{t("files.notGitRepository")}</div>;
  }
  if (rows.length === 0) {
    return <div className={styles.state} role="status">{t("files.graphEmpty")}</div>;
  }

  return (
    <section className={`${styles.branchPalette} ${styles.section}`} aria-label={t("files.tabGraph")}>
      <div className={styles.list}>
        {rows.map((row, index) => {
          const cx = laneX(row.lane);
          const color = laneColor(row.colorIndex);
          const isHead = index === 0;
          const isActive = hovered?.row.commit.hash === row.commit.hash;
          const relTime = row.commit.timestamp > 0
            ? formatRelativeTime(new Date(row.commit.timestamp * 1000), locale, now)
            : "";
          const refs = row.commit.refs.map((raw) => describeGitRef(raw, data.branch));
          const visibleRefs = refs.slice(0, 2);
          const extraRefCount = refs.length - visibleRefs.length;
          const copied = copiedHash === row.commit.shortHash;
          const strokeOpacity = isActive ? 1 : 0.85;

          return (
            <button
              key={row.commit.hash}
              type="button"
              className={styles.row}
              data-head={isHead || undefined}
              data-active={isActive || undefined}
              onMouseEnter={(event) => scheduleHover(row, event.currentTarget, hovered !== null)}
              onMouseLeave={clearHover}
              onFocus={(event) => scheduleHover(row, event.currentTarget, true)}
              onBlur={clearHover}
              onClick={() => handleCopyHash(row.commit.hash, row.commit.shortHash)}
            >
              <svg
                className={styles.graphCell}
                width={svgWidth}
                height={ROW_HEIGHT}
                viewBox={`0 0 ${svgWidth} ${ROW_HEIGHT}`}
                aria-hidden="true"
              >
                {row.passThroughLanes.map((pass) => {
                  const px = laneX(pass.lane);
                  return (
                    <line
                      key={`pass-${pass.lane}`}
                      x1={px}
                      y1={0}
                      x2={px}
                      y2={ROW_HEIGHT}
                      stroke={laneColor(pass.colorIndex)}
                      strokeWidth="1.8"
                      strokeOpacity="0.65"
                      strokeLinecap="round"
                    />
                  );
                })}
                {row.hasIncoming && (
                  <line
                    x1={cx}
                    y1={0}
                    x2={cx}
                    y2={NODE_Y}
                    stroke={color}
                    strokeWidth="1.8"
                    strokeOpacity={strokeOpacity}
                    strokeLinecap="round"
                  />
                )}
                {row.incomingMergeLanes.map((merge) => {
                  const mx = laneX(merge.fromLane);
                  const midY = NODE_Y * 0.5;
                  return (
                    <path
                      key={`in-${merge.fromLane}`}
                      d={`M ${mx} 0 C ${mx} ${midY}, ${cx} ${midY}, ${cx} ${NODE_Y}`}
                      fill="none"
                      stroke={laneColor(merge.colorIndex)}
                      strokeWidth="1.8"
                      strokeOpacity={strokeOpacity}
                      strokeLinecap="round"
                    />
                  );
                })}
                {row.outgoingEdges.map((edge, edgeIndex) => {
                  const x1 = laneX(edge.fromLane);
                  const x2 = laneX(edge.toLane);
                  const edgeColor = laneColor(edge.colorIndex);
                  if (x1 === x2) {
                    return (
                      <line
                        key={`edge-${edgeIndex}`}
                        x1={x1}
                        y1={NODE_Y}
                        x2={x2}
                        y2={ROW_HEIGHT}
                        stroke={edgeColor}
                        strokeWidth="1.8"
                        strokeOpacity={strokeOpacity}
                        strokeLinecap="round"
                      />
                    );
                  }
                  const midY = NODE_Y + (ROW_HEIGHT - NODE_Y) * 0.55;
                  return (
                    <path
                      key={`edge-${edgeIndex}`}
                      d={`M ${x1} ${NODE_Y} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${ROW_HEIGHT}`}
                      fill="none"
                      stroke={edgeColor}
                      strokeWidth="1.8"
                      strokeOpacity={strokeOpacity}
                      strokeLinecap="round"
                    />
                  );
                })}
                {isHead && (
                  <circle
                    cx={cx}
                    cy={NODE_Y}
                    r={6.5}
                    fill={color}
                    fillOpacity="0.2"
                  />
                )}
                <circle
                  cx={cx}
                  cy={NODE_Y}
                  r={isHead || isActive ? 4.2 : 3.4}
                  fill={isHead || isActive ? color : "var(--tool-bg)"}
                  stroke={color}
                  strokeWidth="2"
                />
              </svg>
              <div className={styles.body}>
                <span className={styles.subject} dir="auto">{row.commit.subject}</span>
                <div className={styles.meta}>
                  <span className={styles.hash}>{row.commit.shortHash}</span>
                  {visibleRefs.map((badge) => (
                    <span
                      key={badge.raw}
                      className={styles.refBadge}
                      data-kind={badge.kind}
                      style={{ "--ref-color": color } as CSSProperties}
                    >
                      {badge.label}
                    </span>
                  ))}
                  {extraRefCount > 0 && <span className={styles.refMore}>+{extraRefCount}</span>}
                  {copied ? (
                    <span className={styles.copied}>{t("files.graphCopiedHash", { hash: row.commit.shortHash })}</span>
                  ) : relTime ? (
                    <span className={styles.time}>{relTime}</span>
                  ) : null}
                </div>
              </div>
            </button>
          );
        })}
      </div>
      {hovered && (
        <CommitTooltip hovered={hovered} currentBranch={data.branch} now={now} />
      )}
    </section>
  );
}

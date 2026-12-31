"use client";

import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import { formatRelativeTime } from "@/lib/i18n/format";
import type { GitLogResponse } from "@pi-web-desktop/contracts/git-log";
import type { GitSectionProps } from "@pi-web-desktop/component-sdk/web";
import { buildGitGraphRows } from "./git-graph";
import styles from "./git-graph.module.css";

const LANE_SPACING = 12;
const LANE_OFFSET_X = 7;
const ROW_HEIGHT = 44;
const NODE_Y = 16;

const LANE_COLORS = [
  "var(--brand)",
  "var(--accent)",
  "var(--text-muted)",
  "var(--text-dim)",
] as const;

function laneX(lane: number): number {
  return LANE_OFFSET_X + lane * LANE_SPACING;
}

function laneColor(index: number): string {
  return LANE_COLORS[index % LANE_COLORS.length];
}

export function GitGraph({ cwd, refreshKey, signal }: GitSectionProps & { signal: AbortSignal }) {
  const { locale } = useI18n();
  const [snapshot, setSnapshot] = useState<{ data: GitLogResponse; now: Date } | null>(null);

  useEffect(() => {
    if (signal.aborted) return;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    fetch(`/api/git/log?cwd=${encodeURIComponent(cwd)}&limit=20`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as GitLogResponse;
      })
      .then(data => {
        if (!controller.signal.aborted) setSnapshot({ data, now: new Date() });
      })
      .catch(() => {
        if (!controller.signal.aborted) setSnapshot(null);
      });
    return () => {
      signal.removeEventListener("abort", abort);
      abort();
    };
  }, [cwd, refreshKey, signal]);

  const data = snapshot?.data;
  const rows = useMemo(() => buildGitGraphRows(data?.commits ?? []), [data?.commits]);
  const maxLane = useMemo(() => rows.reduce((max, row) => Math.max(max, row.maxLane), 0), [rows]);
  const svgWidth = Math.max(18, (maxLane + 1) * LANE_SPACING + 4);

  if (!snapshot || !data?.isGitRepository || rows.length === 0) return null;

  return (
    <section className={styles.section} aria-label="Git Graph">
      <div className={styles.header}>
        <span className={styles.heading}>Git Graph</span>
        {data.branch && <span className={styles.branch} title={data.branch}>{data.branch}</span>}
      </div>
      <div className={styles.list}>
        {rows.map((row, index) => {
          const cx = laneX(row.lane);
          const color = laneColor(row.colorIndex);
          const relTime = row.commit.timestamp > 0
            ? formatRelativeTime(new Date(row.commit.timestamp * 1000), locale, snapshot.now)
            : "";
          return (
            <div key={row.commit.hash} className={styles.row} data-head={index === 0 || undefined} title={`${row.commit.shortHash} · ${row.commit.subject} (${row.commit.author})`}>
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
                      strokeWidth="1.6"
                      strokeOpacity="0.45"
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
                    strokeWidth="1.6"
                    strokeOpacity="0.7"
                  />
                )}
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
                        strokeWidth="1.6"
                        strokeOpacity="0.7"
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
                      strokeWidth="1.6"
                      strokeOpacity="0.7"
                    />
                  );
                })}
                <circle
                  cx={cx}
                  cy={NODE_Y}
                  r={index === 0 ? 4 : 3.2}
                  fill={index === 0 ? color : "var(--tool-bg)"}
                  stroke={color}
                  strokeWidth="1.8"
                />
              </svg>
              <div className={styles.body}>
                <span className={styles.subject} dir="auto">{row.commit.subject}</span>
                <div className={styles.meta}>
                  <span className={styles.hash}>{row.commit.shortHash}</span>
                  {row.commit.refs.slice(0, 2).map((ref) => (
                    <span key={ref} className={styles.refBadge} title={ref}>{ref}</span>
                  ))}
                  {relTime && <span className={styles.time}>{relTime}</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

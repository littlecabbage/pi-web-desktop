import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { Badge, Button, PanelState, Tooltip } from "@pi-web-desktop/ui/ui";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { formatRelativeTime } from "@pi-web-desktop/i18n/format";
import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import type { GitLogCommit, GitLogResponse } from "@pi-web-desktop/contracts/git-log";
import type { GitSectionProps } from "@pi-web-desktop/component-sdk/web";
import { BRANCH_COLOR_COUNT, buildGitGraphRows, describeGitRef, type GitGraphRow, type GitRefBadge } from "./git-graph";
import styles from "./git-graph.module.css";

const LANE_SPACING = 12;
const LANE_OFFSET_X = 7;
const VIEWBOX_HEIGHT = 48;
const NODE_Y = 16;
const HOVER_DELAY_MS = 100;
const FETCH_LIMIT = 50;

const LANE_COLORS = Array.from({ length: BRANCH_COLOR_COUNT }, (_, i) => `var(--git-branch-${i})`);

function laneX(lane: number): number {
  return LANE_OFFSET_X + lane * LANE_SPACING;
}

function laneColor(index: number): string {
  return LANE_COLORS[((index % BRANCH_COLOR_COUNT) + BRANCH_COLOR_COUNT) % BRANCH_COLOR_COUNT];
}

function RefBadge({ badge }: { badge: GitRefBadge }) {
  return (
    <Badge variant="outline" className={styles.refBadge} data-kind={badge.kind}>
      <span className="truncate" dir="auto">{badge.label}</span>
    </Badge>
  );
}

function CommitTooltip({
  row,
  currentBranch,
  now,
  id,
}: {
  row: GitGraphRow;
  currentBranch: string | null;
  now: Date;
  id: string;
}) {
  const { locale, t } = useI18n();
  const { commit, colorIndex } = row;
  const color = laneColor(colorIndex);
  const date = commit.timestamp > 0 ? new Date(commit.timestamp * 1000) : null;
  const absTime = date
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date)
    : "";
  const relTime = date ? formatRelativeTime(date, locale, now) : "";
  const refs = commit.refs.map((raw) => describeGitRef(raw, currentBranch));

  return (
    <Tooltip.Popup
      id={id}
      role="tooltip"
      className={`${styles.branchPalette} ${styles.tooltip} shadow-lg`}
      style={{ "--branch-color": color } as CSSProperties}
    >
      <div className={styles.tooltipHeader}>
        <span className={styles.tooltipDot} aria-hidden="true" />
        <span className={styles.tooltipHash} title={commit.hash}>{commit.hash}</span>
      </div>
      <div className={styles.tooltipSubject} dir="auto">{commit.subject}</div>
      {commit.body && <div className={styles.tooltipBody} dir="auto">{commit.body}</div>}
      {refs.length > 0 && (
        <div className={styles.tooltipRefs}>
          {refs.map((badge) => <RefBadge key={badge.raw} badge={badge} />)}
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
            <span>{t("files.graphParents")}:</span>
            {commit.parents.map((parent) => (
              <span key={parent}>{parent.slice(0, 7)}</span>
            ))}
          </div>
        )}
      </div>
    </Tooltip.Popup>
  );
}

export function GitGraph({ cwd, refreshKey, signal }: GitSectionProps & { signal: AbortSignal }) {
  const { locale, t } = useI18n();
  const [data, setData] = useState<GitLogResponse | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [tooltip] = useState(() => Tooltip.createHandle<GitGraphRow>());
  const tooltipId = useId();
  const [copiedCommit, setCopiedCommit] = useState<GitLogCommit | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (signal.aborted) return;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    setLoading(true);
    setFailed(false);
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
  }, [cwd, refreshKey, signal]);

  useEffect(() => {
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && document.getElementById(tooltipId)?.contains(event.target)) return;
      if (tooltip.isOpen) tooltip.close();
    };
    window.addEventListener("scroll", dismiss, { capture: true, passive: true });
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, [tooltip, tooltipId]);

  const handleCopyHash = useCallback((commit: GitLogCommit) => {
    if (!navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(commit.hash).then(() => {
      if (signal.aborted) return;
      setCopiedCommit(commit);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedCommit(null), 1500);
    }).catch(() => {});
  }, [signal]);

  const rows = useMemo(() => buildGitGraphRows(data?.commits ?? []), [data?.commits]);
  const maxLane = useMemo(() => rows.reduce((max, row) => Math.max(max, row.maxLane), 0), [rows]);
  const svgWidth = Math.max(18, (maxLane + 1) * LANE_SPACING + 4);

  if (loading && !data) return <PanelState tone="loading">{t("files.graphLoading")}</PanelState>;
  if (failed) return <PanelState tone="error">{t("files.graphFailed")}</PanelState>;
  if (!data?.isGitRepository) return <PanelState>{t("files.notGitRepository")}</PanelState>;
  if (rows.length === 0) return <PanelState>{t("files.graphEmpty")}</PanelState>;

  return (
    <section className={`${styles.branchPalette} ${styles.section}`} aria-label={t("files.tabGraph")} aria-busy={loading}>
      <Tooltip.Provider delay={HOVER_DELAY_MS}>
        {rows.map((row, index) => {
          const cx = laneX(row.lane);
          const color = laneColor(row.colorIndex);
          const isHead = index === 0;
          const relTime = row.commit.timestamp > 0
            ? formatRelativeTime(new Date(row.commit.timestamp * 1000), locale, now)
            : "";
          const refs = row.commit.refs.map((raw) => describeGitRef(raw, data.branch));
          const visibleRefs = refs.slice(0, 2);
          const extraRefCount = refs.length - visibleRefs.length;
          const copied = copiedCommit?.hash === row.commit.hash;
          const nodeX = `${cx / svgWidth * 100}%`;
          const nodeY = `${NODE_Y / VIEWBOX_HEIGHT * 100}%`;

          return (
            <Tooltip.Trigger
              key={row.commit.hash}
              handle={tooltip}
              payload={row}
              closeOnClick={false}
              render={(props, state) => (
                <Button {...props} variant="ghost" aria-describedby={state.open ? tooltipId : undefined} />
              )}
              className={styles.row}
              data-head={isHead || undefined}
              aria-label={`${row.commit.subject} · ${t("session.copy", { value: row.commit.shortHash })}`}
              style={{ "--branch-color": color } as CSSProperties}
              onClick={() => handleCopyHash(row.commit)}
            >
              {/* Only the paths stretch. Percentage centers keep circular nodes aligned
                  when the font grows or a narrow panel compresses a wide graph. */}
              <svg className={styles.graphCell} width={svgWidth} height="100%" aria-hidden="true">
                <svg viewBox={`0 0 ${svgWidth} ${VIEWBOX_HEIGHT}`} preserveAspectRatio="none">
                  {row.passThroughLanes.map((pass) => {
                    const px = laneX(pass.lane);
                    return (
                      <line
                        key={`pass-${pass.lane}`}
                        x1={px}
                        y1={0}
                        x2={px}
                        y2={VIEWBOX_HEIGHT}
                        stroke={laneColor(pass.colorIndex)}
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
                    />
                  )}
                  {row.incomingMergeLanes.map((merge) => {
                    const mx = laneX(merge.fromLane);
                    const midY = NODE_Y * 0.5;
                    return (
                      <path
                        key={`in-${merge.fromLane}`}
                        d={`M ${mx} 0 C ${mx} ${midY}, ${cx} ${midY}, ${cx} ${NODE_Y}`}
                        stroke={laneColor(merge.colorIndex)}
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
                          y2={VIEWBOX_HEIGHT}
                          stroke={edgeColor}
                        />
                      );
                    }
                    const midY = NODE_Y + (VIEWBOX_HEIGHT - NODE_Y) * 0.55;
                    return (
                      <path
                        key={`edge-${edgeIndex}`}
                        d={`M ${x1} ${NODE_Y} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${VIEWBOX_HEIGHT}`}
                        stroke={edgeColor}
                      />
                    );
                  })}
                </svg>
                {isHead && <circle cx={nodeX} cy={nodeY} r={6.5} fill={color} fillOpacity="0.2" />}
                <circle className={styles.node} cx={nodeX} cy={nodeY} r={3.5} stroke={color} strokeWidth="2" />
              </svg>
              <span className={styles.body}>
                <span className={styles.subject} dir="auto">{row.commit.subject}</span>
                <span className={styles.meta}>
                  <span className={styles.hash}>{row.commit.shortHash}</span>
                  {!copied && visibleRefs.map((badge) => <RefBadge key={badge.raw} badge={badge} />)}
                  {!copied && extraRefCount > 0 && <span className={styles.refMore}>+{extraRefCount}</span>}
                  {copied ? (
                    <span className={styles.copied}>{t("files.graphCopiedHash", { hash: row.commit.shortHash })}</span>
                  ) : relTime ? (
                    <span className={styles.time}>{relTime}</span>
                  ) : null}
                </span>
              </span>
            </Tooltip.Trigger>
          );
        })}
        <Tooltip.Root handle={tooltip} disabled={loading}>
          {({ payload }) => payload && (
            <Tooltip.Portal>
              <Tooltip.Positioner side="left" align="start" sideOffset={10} collisionPadding={12} className="z-[60]">
                <CommitTooltip id={tooltipId} row={payload} currentBranch={data.branch} now={now} />
              </Tooltip.Positioner>
            </Tooltip.Portal>
          )}
        </Tooltip.Root>
      </Tooltip.Provider>
      <span role="status" className="sr-only">
        {copiedCommit && t("files.graphCopiedHash", { hash: copiedCommit.shortHash })}
      </span>
    </section>
  );
}

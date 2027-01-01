import { Fragment, type ReactNode } from "react";
import type { DebugSessionDetail, DebugSessionSummary, DebugSnapshotResponse } from "@pi-web-desktop/contracts/debug-types";
import { sessionRowTitle } from "@pi-web-desktop/session-content/session-title";
import { FolderIcon } from "@pi-web-desktop/ui/SidebarIcons";
import { DEBUG_STATUS_KEYS, barFraction, debugStatusState, joinParts as join, type DebugTone } from "./state/debug-panel-state";
import { debugSessionTitle, type DebugSessionGroup, type DebugSessionRow } from "./state/session-groups";
import { formatAgo, formatDebugDuration, formatDebugSeconds, shortDebugId, type DebugServerClock } from "./state/time";
import { pageAgentStreamCount } from "./state/connection-pool";
import { type DebugPageReading } from "./state/poller";
import type { Translate } from "@pi-web-desktop/i18n/types";
import type { Ctx } from "./panel-types";
import { type BadgeItem, BadgeRun, Bar } from "./controls";
import { StatusSlot } from "./PageMetrics";
import { startsTitle, detailStatus, SessionDetail, DetailBadges } from "./SessionDetail";

// ── C3. Sessions on the server, the chat's details under its row ──

export function SessionList({ reply, detail, groups, targetSessionId, sources, ctx }: {
  reply: DebugSnapshotResponse | null;
  /** The chat's session in full: its row shows the holders the summaries lack, its details below. */
  detail: DebugSessionDetail | null;
  groups: readonly DebugSessionGroup[] | null;
  targetSessionId: string | null;
  sources: DebugPageReading["sources"];
  ctx: Ctx;
}) {
  const { t, clock } = ctx;
  if (!reply || !clock || !groups) return <div className="debug-empty">{t("debug.poll.waiting")}</div>;
  const listed = detail !== null && groups.some((group) => group.rows.some((row) => row.current && row.id === detail.sessionId));
  // Above the groups: no chat, an answer still about another one, or a chat the server holds
  // nothing for, which has no row to sit under.
  let lead: ReactNode = null;
  if (!targetSessionId) lead = <div className="debug-empty">{t("debug.server.noSession")}</div>;
  else if (!detail) lead = <div className="debug-empty">{t("debug.poll.waiting")}</div>;
  else if (!listed) lead = <UnlistedCurrent detail={detail} clock={clock} ctx={ctx} />;
  return (
    <div className="debug-list">
      {lead}
      {groups.length === 0 && !(detail && !listed) && <div className="debug-empty">{t("debug.none")}</div>}
      {/* What the rows' columns are: the badges and the countdown say nothing on their own. */}
      {groups.length > 0 && (
        <div className="debug-row debug-list-head" aria-hidden="true">
          <span />
          <span>{t("debug.sessions.head.session")}</span>
          <span className="debug-list-head-holders">{t("debug.sessions.head.holders")}</span>
          <span className="debug-list-head-idle">{t("debug.server.idle")}</span>
        </div>
      )}
      {groups.map((group) => (
        <div key={group.key} className="debug-group">
          <div className="debug-group-head">
            {group.name !== null && <FolderIcon size={11} />}
            <span className="debug-group-name">{group.name ?? t("debug.sessions.unlisted")}</span>
            <span className="debug-group-count">{group.rows.filter((row) => row.summary !== null).length}</span>
          </div>
          {group.rows.map((row) => {
            const mine = row.current && detail?.sessionId === row.id ? detail : null;
            return (
              <Fragment key={row.id}>
                <SessionRow
                  row={row}
                  sources={sources}
                  idleTimeoutMs={reply.server.idleTimeoutMs}
                  clock={clock}
                  ctx={ctx}
                  current={mine ? currentRowExtras(mine, clock, ctx) : undefined}
                />
                {mine && <SessionDetail detail={mine} clock={clock} ctx={ctx} />}
              </Fragment>
            );
          })}
        </div>
      ))}
    </div>
  );
}

interface CurrentRowExtras {
  /** Its holders, which the other rows' summaries lack. */
  badges: ReactNode;
  /** The reap countdown to the second, with what moves it. */
  idleTitle?: string;
  /** When it last started and closed. */
  startsTitle?: string;
}

function currentRowExtras(detail: DebugSessionDetail, clock: DebugServerClock, ctx: Ctx): CurrentRowExtras {
  const { t } = ctx;
  const ago = (at: number) => formatAgo(clock.age(at), t);
  const idle = detail.wrapper?.idle ?? null;
  const lifecycle = detail.lifecycle;
  return {
    badges: <DetailBadges detail={detail} clock={clock} ctx={ctx} />,
    idleTitle: idle && idle.nextCheckAt !== null ? join([
      `${t("debug.server.idle")} ${formatDebugDuration(clock.remaining(idle.nextCheckAt), t)}`,
      idle.timeoutMs > 0 && t("debug.server.idleTimeout", { time: formatDebugDuration(idle.timeoutMs, t) }),
      idle.lastResetAt !== null && t("debug.server.idleReset", { time: ago(idle.lastResetAt) }),
      t(idle.forcedByStop ? "debug.server.idleForced" : "debug.server.idleHint"),
    ]) : undefined,
    startsTitle: lifecycle && lifecycle.starts > 1 ? startsTitle(lifecycle, ago, t) : undefined,
  };
}

/** The chat when the server holds no wrapper or stream for it: its row on its own, its state below. */
function UnlistedCurrent({ detail, clock, ctx }: { detail: DebugSessionDetail; clock: DebugServerClock; ctx: Ctx }) {
  const { t, titleOf } = ctx;
  const name = titleOf(detail.sessionId) ?? shortDebugId(detail.sessionId);
  const status = detailStatus(detail);
  return (
    <div className="debug-group">
      <div className="debug-row is-current has-detail is-placeholder" title={t("debug.sessions.current")}>
        <span className="debug-row-status"><StatusSlot state={status} label={t(DEBUG_STATUS_KEYS[status])} /></span>
        <span className="debug-row-title"><span className="debug-row-name">{name}</span></span>
      </div>
      <SessionDetail detail={detail} clock={clock} ctx={ctx} unlisted />
    </div>
  );
}

function SessionRow({ row, sources, idleTimeoutMs, clock, ctx, current }: {
  row: DebugSessionRow;
  sources: DebugPageReading["sources"];
  idleTimeoutMs: number;
  clock: DebugServerClock;
  ctx: Ctx;
  /** The chat's row: what the session's detail adds to the summary. */
  current?: CurrentRowExtras;
}) {
  const { t } = ctx;
  const summary = row.summary;
  const name = row.info ? sessionRowTitle(row.info) : shortDebugId(row.id);
  const remaining = summary && summary.nextIdleCheckAt !== null ? clock.remaining(summary.nextIdleCheckAt) : null;
  const state = summary ? debugStatusState(summary) : null;
  // The chat's row with its details: they follow on the same tint.
  const className = ["debug-row", row.depth === 1 && "is-sub", row.current && "is-current", current && "has-detail", row.placeholder && "is-placeholder"]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className={className}
      title={join([row.current && t("debug.sessions.current"), summary ? debugSessionTitle(summary, remaining, t) : name])}
    >
      <span className="debug-row-status">{state && <StatusSlot state={state} label={t(DEBUG_STATUS_KEYS[state])} />}</span>
      <span className="debug-row-title">
        {row.depth === 1 && <span className="debug-row-branch" aria-hidden="true" />}
        <span className="debug-row-name">{name}</span>
        {summary && summary.starts > 1 && <span className="debug-row-starts" title={current?.startsTitle}>{`↻${summary.starts}`}</span>}
      </span>
      {summary && (
        <SessionRowCells
          summary={summary}
          mine={pageAgentStreamCount(sources, row.id)}
          remaining={remaining}
          idleTimeoutMs={idleTimeoutMs}
          t={t}
          badges={current?.badges}
          idleTitle={current?.idleTitle}
        />
      )}
    </div>
  );
}

function SessionRowCells({ summary, mine, remaining, idleTimeoutMs, t, badges, idleTitle }: {
  summary: DebugSessionSummary;
  badges?: ReactNode;
  idleTitle?: string;
  /** This page's streams for the session: the first badges are filled. */
  mine: number;
  remaining: number | null;
  idleTimeoutMs: number;
  t: Translate;
}) {
  const streamsLabel = t("debug.overlay.streams", { count: summary.eventStreams });
  const ours = Math.min(summary.eventStreams, mine);
  const streams: BadgeItem[] = Array.from({ length: summary.eventStreams }, (_, index) => (
    index < ours ? { tone: "accent", filled: true, title: streamsLabel } : { tone: "muted", title: streamsLabel }
  ));
  // The summary holds no holders and no provider names: outlined, and the generic word.
  const providersLabel = t("debug.overlay.providers", { count: summary.providers });
  const providers: BadgeItem[] = Array.from({ length: summary.providers }, () => ({ tone: "muted", title: providersLabel }));
  const idleShown = remaining !== null && (idleTimeoutMs > 0 || summary.forcedByStop);
  const idleTone: DebugTone = summary.forcedByStop ? "warning" : "dim";
  const forcedLabel = remaining !== null ? t("debug.overlay.closesIn", { time: formatDebugSeconds(remaining, t) }) : undefined;
  return (
    <>
      {/* One cell for both runs: a second line under the title in a narrow panel. */}
      <span className="debug-row-badges">
        {badges ?? (
          <>
            <BadgeRun text="SSE" items={streams} cap={3} label={streamsLabel} />
            <BadgeRun text={t("debug.box.provider")} items={providers} cap={1} label={providersLabel} />
          </>
        )}
      </span>
      <span className={`debug-row-idle is-${idleTone}`} title={idleTitle}>
        {idleShown && remaining !== null && (
          <>
            {idleTimeoutMs > 0 && (
              <Bar fraction={barFraction(remaining, idleTimeoutMs) ?? 0} tone={idleTone} width={36} height={3} className="debug-row-idle-bar" />
            )}
            {/* Closing after Stop, at every width: a stop square, not the amber alone. */}
            {summary.forcedByStop && <span className="debug-row-forced" role="img" aria-label={forcedLabel} title={forcedLabel} />}
            <span className="debug-row-idle-text">{formatDebugSeconds(remaining, t)}</span>
          </>
        )}
      </span>
    </>
  );
}

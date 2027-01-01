import type { DebugSnapshotResponse } from "@pi-web-desktop/contracts/debug-types";
import { DEBUG_SOURCE_KIND_KEYS, debugHolderLabel, joinParts as join, thisPageFirst } from "./state/debug-panel-state";
import { formatCountdown, formatDebugDuration, shortDebugId } from "./state/time";
import type { Ctx } from "./panel-types";
import { Glyph, type BadgeItem, BadgeRun, ClientIcons } from "./controls";

// ── C2. Server: totals in the head ──

export function ServerHead({ reply, ctx }: { reply: DebugSnapshotResponse | null; ctx: Ctx }) {
  const { t, clock } = ctx;
  const title = <span className="debug-section-title">{t("debug.section.server")}</span>;
  if (!reply || !clock) {
    return (
      <div className="debug-col-head debug-server-head">
        {title}
        <span>{t("debug.poll.waiting")}</span>
      </div>
    );
  }
  const global = reply.server;
  const wrappers = t("debug.global.wrappersValue", { ...global.wrappers });
  const timers = `${t("debug.global.timers")}: ${t("debug.global.timersValue", {
    idle: global.idleTimeoutMs > 0 ? formatDebugDuration(global.idleTimeoutMs, t) : t("debug.server.idleDisabled"),
    heartbeat: formatDebugDuration(global.heartbeatMs, t),
  })}\n${wrappers}`;
  const terminals = global.terminals;
  const terminalsLabel = join([
    `${t("debug.global.terminals")}: ${t("debug.global.terminalsValue", {
      count: terminals.count,
      listeners: terminals.listeners,
      detached: terminals.detached,
      exited: terminals.exited,
    })}`,
    terminals.nextCleanupAt !== null && t("debug.global.cleanup", { time: formatCountdown(clock.remaining(terminals.nextCleanupAt), t) }),
  ]);
  // Detached shells first (dashed), then exited ones (faint), then the rest.
  const terminalItems: BadgeItem[] = Array.from({ length: terminals.count }, (_, index) => {
    if (index < terminals.detached) return { tone: "dim", dashed: true, title: terminalsLabel };
    if (index < terminals.detached + terminals.exited) return { tone: "muted", faded: true, title: terminalsLabel };
    return { tone: "muted", title: terminalsLabel };
  });
  const watchesLabel = `${t("debug.global.fileWatches")}: ${global.fileWatches}`;
  const starting = global.wrappers.starting;
  return (
    <div className="debug-col-head debug-server-head">
      {title}
      <span className="debug-server-item" title={timers}>
        <Glyph kind="server" />
        <span>{`${t("debug.global.uptime")} ${formatDebugDuration(clock.age(global.startedAt), t)}`}</span>
      </span>
      {/* Wrappers still starting: the status slot's dashed ring each, as on the rows. */}
      {starting > 0 && (
        <span className="debug-run" role="img" aria-label={wrappers} title={wrappers}>
          {Array.from({ length: Math.min(starting, 4) }, (_, index) => (
            <span key={index} className="debug-status"><span className="debug-status-ring is-starting" /></span>
          ))}
          {starting > 4 && <span className="debug-run-more">{`+${starting - 4}`}</span>}
        </span>
      )}
      <BadgeRun
        text={t("debug.box.file")}
        items={Array.from({ length: global.fileWatches }, () => ({ tone: "muted" as const, title: watchesLabel }))}
        cap={4}
        label={watchesLabel}
      />
      <BadgeRun text={t("debug.box.terminal")} items={terminalItems} cap={4} label={terminalsLabel} />
    </div>
  );
}

/**
 * The pages holding the server's event streams, one row each: who it is (browser and system
 * marks and words, its reported address), which page, and how many SSE connections it holds of
 * every kind (the agent's, terminals', file watches'; each takes one of the browser's), with the
 * server's total in the head. This page first, on the current row's tint. What a page is lives
 * here once rather than in every badge of every session it holds.
 */
export function PageList({ reply, ctx }: { reply: DebugSnapshotResponse | null; ctx: Ctx }) {
  const { t, myHolder } = ctx;
  if (!reply) return null;
  const { pages, sseTotal } = reply.server;
  if (sseTotal === 0 && pages.length === 0) return null;
  const holders = thisPageFirst(pages, myHolder);
  return (
    <div className="debug-pages">
      <div className="debug-page-row debug-list-head">
        <span className="debug-pages-title">{`${t("debug.pages.title")} ${holders.length}`}</span>
        <span className="debug-page-count">{`SSE ${t("debug.global.streamTotal", { count: sseTotal })}`}</span>
      </div>
      {holders.map((entry, index) => {
        const mine = entry.holder !== null && entry.holder === myHolder;
        const page = debugHolderLabel(entry.holder, myHolder, t);
        const count = entry.agent + entry.terminal + entry.fileWatch;
        // By kind, as the page's own meter counts them.
        const kinds = join([
          entry.agent > 0 && `${t(DEBUG_SOURCE_KIND_KEYS.agent)} ${entry.agent}`,
          entry.terminal > 0 && `${t(DEBUG_SOURCE_KIND_KEYS.terminal)} ${entry.terminal}`,
          entry.fileWatch > 0 && `${t(DEBUG_SOURCE_KIND_KEYS["file-watch"])} ${entry.fileWatch}`,
        ]);
        return (
          <div
            key={`${entry.holder ?? ""}:${index}`}
            className={`debug-page-row${mine ? " is-current" : ""}`}
            title={join([page, entry.client, entry.address, `SSE ${count}`, kinds])}
          >
            <span className="debug-page-icons"><ClientIcons client={entry.client} /></span>
            <span className={`debug-page-client${entry.client ? "" : " is-dim"}`}>{entry.client ?? t("debug.pages.unknownClient")}</span>
            <span className="debug-page-address">{entry.address ?? "—"}</span>
            {/* "this page", or another page's short id: the column says the rest. */}
            <span className="debug-page-holder">{mine ? t("debug.holder.thisPage") : entry.holder !== null ? shortDebugId(entry.holder) : t("debug.holder.none")}</span>
            <span className="debug-page-count">{count}</span>
          </div>
        );
      })}
    </div>
  );
}

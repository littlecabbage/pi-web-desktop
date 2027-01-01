import { DeleteConfirm } from "@pi-web-desktop/ui/ui/DeleteConfirm";
import type { Translate } from "@pi-web-desktop/i18n/types";
import { memo, useEffect, useRef, useState, type DragEvent as ReactDragEvent, type ReactNode } from "react";
import { splitForkSuffix } from "@pi-web-desktop/session-content/session-fork-name";
import type { SidebarLayout } from "@web/workspace/sidebar/session-tree";
import type { SessionInfo } from "@pi-web-desktop/session-content/types";
import { isPlainActivation, sessionDeepLink } from "@pi-web-desktop/component-sdk/session-links";
import { SESSION_DRAG_MIME, sessionDragData } from "@web/sessions/catalog/session-drag";
import { formatRelativeTime, formatShortRelativeTime } from "@pi-web-desktop/i18n/format";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { ArchiveIcon, BranchIcon, MoreIcon, RestoreIcon, SpinnerIcon } from "@pi-web-desktop/ui/SidebarIcons";
import type { SessionRow } from "./tree-types";
import { sessionRowTitle } from "@pi-web-desktop/session-content/session-title";
import { isImeKey, anchorOf, type Handlers, rowStyle } from "./row-events";

const DELETE_TITLE_MAX = 22;

/** A session row dragged into the composer quotes that session (#1716). The row
 *  writes it under our own type, so the drop tells it apart from a file, and a
 *  link dragged in from another app never looks like one. */
function startSessionDrag(event: ReactDragEvent<HTMLElement>, root: SessionInfo) {
  const dataTransfer = event.dataTransfer;
  if (!dataTransfer) return;
  const title = root.name || root.firstMessage || root.id;
  dataTransfer.effectAllowed = "copy";
  dataTransfer.setData(SESSION_DRAG_MIME, sessionDragData({
    id: root.id,
    title,
    cwd: root.cwd,
    modified: root.modified,
  }));
  // A plain-text copy for any other drop target (an editor, a terminal).
  dataTransfer.setData("text/plain", title);
}

export const SessionRowView = memo(function SessionRowView({
  row,
  layout,
  top,
  height,
  now,
  renaming,
  confirming,
  menuOpen,
  handlers,
}: {
  row: SessionRow;
  layout: SidebarLayout;
  top: number;
  height: number;
  now: number;
  renaming: boolean;
  confirming: boolean;
  menuOpen: boolean;
  handlers: Handlers;
}) {
  const { locale, t } = useI18n();
  const { family, context, status } = row;
  const root = family.root;
  const title = sessionRowTitle(root);
  const nowDate = new Date(now);
  const className = [
    "session-tree-row session-tree-session",
    status.selected ? "is-selected" : "",
    status.running ? "is-running" : "",
    context === "archive" ? "is-archived" : "",
    menuOpen ? "is-menu-open" : "",
    confirming ? "is-confirming" : "",
    renaming ? "is-renaming" : "",
  ].filter(Boolean).join(" ");

  if (confirming) {
    // Cut by code points, so an emoji at the cut is never shown in half.
    const titlePoints = Array.from(title);
    const shortTitle = titlePoints.length > DELETE_TITLE_MAX ? `${titlePoints.slice(0, DELETE_TITLE_MAX).join("")}…` : title;
    return (
      <div
        className={className}
        style={rowStyle(top, height)}
        data-row-key={row.key}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || isImeKey(event)) return;
          event.preventDefault();
          event.stopPropagation();
          handlers.current.onDeleteCancel();
        }}
      >
        <DeleteConfirm
          label={t("sidebar.deleteSession", { title: shortTitle })}
          deleteLabel={t("sidebar.delete")}
          cancelLabel={t("sidebar.cancel")}
          onConfirm={(event) => {
            event.stopPropagation();
            handlers.current.onDeleteConfirm(family, event);
          }}
          onCancel={(event) => {
            event.stopPropagation();
            handlers.current.onDeleteCancel();
          }}
        />
      </div>
    );
  }

  if (renaming) {
    return (
      <div className={className} style={rowStyle(top, height)} data-row-key={row.key}>
        <RenameInput
          initialValue={title}
          label={t("sidebar.rename")}
          onCommit={(value) => handlers.current.onRenameCommit(family, value)}
          onCancel={() => handlers.current.onRenameCancel()}
        />
      </div>
    );
  }

  const branch = root.isWorktree && root.branch ? root.branch : null;
  // A fork named by the sidebar's Fork: the ellipsis cuts its title before
  // the suffix that tells it from its source, never the suffix.
  const forkTitle = root.name && root.relation?.kind === "fork" ? splitForkSuffix(root.name) : null;
  const details = root.detailsPending ? "…" : t("sidebar.messagesCount", { count: root.messageCount });
  // Rows outside their project's group name it: the status dots take the
  // place of the name in the right column, so the tooltip says it too.
  const projectPart = context === "pinned" || context === "recent" ? `${row.project.name} · ` : "";
  const tooltip = `${title}\n${projectPart}${details} · ${formatRelativeTime(root.modified, locale, nowDate)}${branch ? ` · ⑂ ${branch}` : ""}`;

  // The right column says the one thing worth knowing: awaiting input, else
  // running, else unread, else when (a pinned or recent row names its project
  // instead).
  // An archived row shows its family's time like every row, never the archive
  // time: an old session archived today read as "just now" (#1351).
  // Nothing sits before the title, so it gets the room.
  let meta: ReactNode;
  let metaState = "";
  let metaTitle: string | undefined;
  if (status.awaiting) {
    // The run is parked on a dialog only the user can answer: the same slot as
    // the spinner, in the unread dot's shape, in warning amber. The tooltip says
    // which of the two it is, since the row keeps its running actions.
    meta = <span className="session-tree-awaiting" role="img" aria-label={t("sidebar.agentAwaitingInput")} />;
    metaState = " is-awaiting";
    metaTitle = t("sidebar.agentAwaitingInput");
  } else if (status.running) {
    meta = <SpinnerIcon size={12} label={t("sidebar.agentRunning")} />;
    metaState = " is-running";
    metaTitle = t("sidebar.agentRunning");
  } else if (status.unread) {
    meta = <span className="session-tree-unread" role="img" aria-label={t("sidebar.newSessionActivity")} />;
    metaState = " is-unread";
    metaTitle = t("sidebar.newActivity");
  } else if (context === "pinned" || context === "recent") {
    meta = <span className="session-tree-project">{row.project.name}</span>;
  } else {
    meta = formatShortRelativeTime(family.latestModified, locale, nowDate);
  }

  // Archive (or restore) one click away: desktop only, never for a running
  // family, which would come straight back.
  const quickAction = layout === "desktop" && (context === "archive" || !status.running);

  const mainContent = (
    <>
      {forkTitle ? (
        <span className="session-tree-title has-fork-suffix">
          {/* dir on the base, not the flex row: an RTL title must not move the suffix. */}
          <span className="session-tree-title-base" dir="auto">{forkTitle.base}</span>
          <span className="session-tree-title-suffix">{forkTitle.suffix}</span>
        </span>
      ) : (
        <span className="session-tree-title" dir="auto">{title}</span>
      )}
      {branch && (
        <span className="session-tree-branch">
          <BranchIcon size={10} className="session-tree-branch-icon" />
          {branch}
        </span>
      )}
      <span className={`session-tree-meta${metaState}`} title={metaTitle}>{meta}</span>
    </>
  );

  return (
    <div
      className={className}
      style={rowStyle(top, height)}
      data-row-key={row.key}
      draggable={!status.transient}
      onDragStart={(event) => startSessionDrag(event, root)}
      onClick={() => handlers.current.onSelectFamily(family)}
      onContextMenu={(event) => handlers.current.onRowContextMenu(row, event)}
      // Read ahead for a mouse or pen only: a finger lands on a row at the
      // start of every scroll, and its tap still reads before switching.
      onPointerEnter={status.transient ? undefined : (event) => { if (event.pointerType !== "touch") handlers.current.onPrefetchFamily(family, false); }}
      onPointerLeave={status.transient ? undefined : () => handlers.current.onPrefetchCancel()}
      onPointerDown={status.transient ? undefined : (event) => { if (event.pointerType !== "touch") handlers.current.onPrefetchFamily(family, true); }}
    >
      {status.transient ? (
        // No file yet: a link would open a session no other tab can load.
        <button type="button" className="session-tree-main" title={tooltip} aria-current={status.selected ? "true" : undefined}>
          {mainContent}
        </button>
      ) : (
        // A real link, so middle-click, Ctrl/Cmd-click and the browser's own
        // gestures open the session in another tab. A plain click (or Enter)
        // stays here and selects it as before; never `target`, which would
        // send plain clicks away too.
        <a
          className="session-tree-main"
          href={sessionDeepLink(root.id)}
          title={tooltip}
          aria-current={status.selected ? "true" : undefined}
          onClick={(event) => {
            // The row's handler must not select it again, nor on a modified click.
            event.stopPropagation();
            if (!isPlainActivation(event)) return;
            event.preventDefault();
            handlers.current.onSelectFamily(family);
          }}
        >
          {mainContent}
        </a>
      )}
      {!status.transient && (
        <span className="session-tree-actions">
          {quickAction && (context === "archive" ? (
            <button
              type="button"
              className="session-tree-action session-tree-quick-action"
              aria-label={t("sidebar.restore")}
              title={t("sidebar.restore")}
              onClick={(event) => {
                event.stopPropagation();
                handlers.current.onRestoreFamily(family);
              }}
            >
              <RestoreIcon size={13} />
            </button>
          ) : (
            <button
              type="button"
              className="session-tree-action session-tree-quick-action"
              aria-label={t("sidebar.archive")}
              title={t("sidebar.archive")}
              onClick={(event) => {
                event.stopPropagation();
                handlers.current.onArchiveFamily(family);
              }}
            >
              <ArchiveIcon size={13} />
            </button>
          ))}
          <button
            type="button"
            className={`session-tree-action session-tree-more-action${menuOpen ? " is-active" : ""}`}
            aria-label={t("sidebar.moreActions")}
            title={t("sidebar.moreActions")}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={(event) => {
              event.stopPropagation();
              const button = event.currentTarget;
              handlers.current.onOpenRowMenu(row, anchorOf(button), button);
            }}
          >
            <MoreIcon size={14} />
          </button>
        </span>
      )}
    </div>
  );
});

export function RenameInput({
  initialValue,
  label,
  maxLength,
  onCommit,
  onCancel,
}: {
  initialValue: string;
  label: string;
  maxLength?: number;
  onCommit: (value: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  // Enter or Escape ends the rename; the blur that follows when the input
  // goes away must not commit a second time (or after a cancel).
  const doneRef = useRef(false);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, []);

  const commit = (text: string) => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCommit(text);
  };

  return (
    <input
      ref={inputRef}
      className="session-tree-rename"
      dir="auto"
      value={value}
      aria-label={label}
      maxLength={maxLength}
      onChange={(event) => setValue(event.target.value)}
      onBlur={(event) => commit(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (isImeKey(event)) return;
        if (event.key === "Enter") {
          event.preventDefault();
          commit(event.currentTarget.value);
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          if (doneRef.current) return;
          doneRef.current = true;
          onCancel();
        }
      }}
    />
  );
}

/**
 * Spinner + count, amber dot + count (awaiting input) and dot + count; the
 * label carries the count for screen readers. Also a project's badge in the
 * project menus (ProjectWorktreePicker), which counts no awaiting.
 */
export function ActivitySummary({ running, awaiting = 0, unread, t }: { running: number; awaiting?: number; unread: number; t: Translate }) {
  if (running === 0 && awaiting === 0 && unread === 0) return null;
  return (
    <span className="session-tree-summary">
      {running > 0 && (
        <span
          className="session-tree-summary-running"
          role="img"
          title={t("sidebar.agentRunning")}
          aria-label={`${t("sidebar.agentRunning")} (${running})`}
        >
          <SpinnerIcon size={10} />
          {running}
        </span>
      )}
      {awaiting > 0 && (
        <span
          className="session-tree-summary-awaiting"
          role="img"
          title={t("sidebar.agentAwaitingInput")}
          aria-label={`${t("sidebar.agentAwaitingInput")} (${awaiting})`}
        >
          <span className="session-tree-summary-dot is-awaiting" />
          {awaiting}
        </span>
      )}
      {unread > 0 && (
        <span
          className="session-tree-summary-unread"
          role="img"
          title={t("sidebar.newSessionActivity")}
          aria-label={`${t("sidebar.newSessionActivity")} (${unread})`}
        >
          <span className="session-tree-summary-dot" />
          {unread}
        </span>
      )}
    </span>
  );
}

import { memo, useEffect, useRef } from "react";
import { MAX_PROJECT_NAME_LENGTH } from "@pi-web-desktop/contracts/session-ui-state";
import type { RecentSection, SidebarRow } from "@web/workspace/sidebar/session-tree";
import type { GroupDragHandlers } from "@web/workspace/sidebar/useGroupDrag";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { ArchiveIcon, ChevronIcon, FolderPlusIcon, MoreIcon, PinIcon, PlusIcon, ProjectFolderIcon } from "@pi-web-desktop/ui/SidebarIcons";
import { type Handlers, rowStyle } from "./row-events";
import { RenameInput, ActivitySummary } from "./SessionRow";

export const GroupRowView = memo(function GroupRowView({
  row,
  top,
  height,
  menuOpen,
  renaming,
  canDrag,
  dragPhase,
  drag,
  handlers,
}: {
  row: Extract<SidebarRow, { kind: "group" }>;
  top: number;
  height: number;
  /** The group's ⋯ menu is open. */
  menuOpen: boolean;
  /** The header is a field for the project's display name. */
  renaming: boolean;
  /** Its band has another group to move it past. */
  canDrag: boolean;
  /** This group is picked up by a long-press, or being dragged. */
  dragPhase: "armed" | "dragging" | null;
  drag: GroupDragHandlers;
  handlers: Handlers;
}) {
  const { t } = useI18n();
  const { project, expanded } = row;
  const rowRef = useRef<HTMLDivElement>(null);
  const className = [
    "session-tree-row session-tree-group",
    project.current ? "is-current" : "",
    menuOpen ? "is-active" : "",
    dragPhase === "armed" ? "is-drag-armed" : "",
  ].filter(Boolean).join(" ");

  // Once a long-press has picked the group up, the finger's moves must not
  // scroll the list. That takes a touchmove listener that is not passive
  // (React's onTouchMove is) and is in place before the touch starts: added
  // later, the browser has already taken the gesture for a scroll. It sits on
  // the header alone, so only touches that start on one wait for it.
  useEffect(() => {
    const element = rowRef.current;
    if (!canDrag || !element) return;
    const onTouchMove = (event: TouchEvent) => drag.onTouchMove(event);
    element.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => element.removeEventListener("touchmove", onTouchMove);
  }, [canDrag, drag]);

  // Seeded with the name shown. The field counts UTF-16 units, the server
  // code points: whatever fits the field, the server takes.
  if (renaming) {
    return (
      <div ref={rowRef} className={`${className} is-renaming`} style={rowStyle(top, height)} data-row-key={row.key}>
        <RenameInput
          initialValue={project.name}
          label={t("sidebar.projectName")}
          maxLength={MAX_PROJECT_NAME_LENGTH}
          onCommit={(value) => handlers.current.onRenameProjectCommit(project, value)}
          onCancel={() => handlers.current.onRenameProjectCancel()}
        />
      </div>
    );
  }

  return (
    <div
      ref={rowRef}
      className={className}
      style={rowStyle(top, height)}
      data-row-key={row.key}
      onPointerDown={canDrag ? (event) => drag.onPointerDown(event, project.key) : undefined}
      onContextMenu={(event) => {
        // A finger's long press picks the group up. Windows sends its menu event
        // on the release, when the drag no longer holds it back.
        if (canDrag && (event.nativeEvent as PointerEvent).pointerType === "touch") event.preventDefault();
        else handlers.current.onGroupContextMenu(project, event);
      }}
    >
      <button
        type="button"
        className="session-tree-group-toggle"
        aria-expanded={expanded}
        title={project.root}
        onClick={(event) => handlers.current.onToggleGroup(project.key, event.altKey)}
      >
        {/* Project folder leads on the left; chevron sits at the right end. */}
        <ProjectFolderIcon size={14} className="session-tree-group-folder" />
        <span className="session-tree-group-name">{project.name}</span>
        {project.pinned && <PinIcon size={10} className="session-tree-group-pin" label={t("sidebar.pinnedProject")} />}
        <span className="session-tree-group-end">
          {!expanded && <ActivitySummary running={row.running} awaiting={row.awaiting} unread={row.unread} t={t} />}
          <ChevronIcon size={12} strokeWidth={2} className={`session-tree-chevron session-tree-group-chevron${expanded ? " is-open" : ""}`} />
        </span>
      </button>
      <span className="session-tree-group-actions">
        <button
          type="button"
          className="session-tree-group-action"
          aria-label={t("sidebar.newSessionInProject", { name: project.name })}
          title={t("sidebar.newSessionInProject", { name: project.name })}
          onClick={(event) => {
            event.stopPropagation();
            handlers.current.onGroupNew(project, event.currentTarget);
          }}
        >
          <PlusIcon size={16} />
        </button>
        <button
          type="button"
          className={`session-tree-group-action${menuOpen ? " is-active" : ""}`}
          aria-label={t("sidebar.projectActions", { name: project.name })}
          title={t("sidebar.projectActions", { name: project.name })}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={(event) => {
            event.stopPropagation();
            handlers.current.onGroupMenu(project, event.currentTarget);
          }}
        >
          <MoreIcon size={13} />
        </button>
      </span>
    </div>
  );
});

const RECENT_SECTION_LABELS = {
  today: "sidebar.recentToday",
  yesterday: "sidebar.recentYesterday",
  week: "sidebar.recentWeek",
  earlier: "sidebar.recentEarlier",
} as const satisfies Record<RecentSection, string>;

export type MoreRow = Extract<SidebarRow, { kind: "pinned-more" | "group-more" | "projects-more" }>;

/** The rows with at most one control: section headers, "show more", footer links. */
export const PlainRowView = memo(function PlainRowView({
  row,
  top,
  height,
  handlers,
  onMoreAction,
}: {
  row: Exclude<SidebarRow, { kind: "session" | "group" | "archive-group" | "spacer" }>;
  top: number;
  height: number;
  handlers: Handlers;
  onMoreAction: (row: MoreRow, action: "more" | "less", button: HTMLElement) => void;
}) {
  const { t } = useI18n();
  const style = rowStyle(top, height);

  switch (row.kind) {
    case "pinned-header":
    case "recent-header": {
      // A date section is a section label like the pinned one, in its look.
      const label = row.kind === "pinned-header" ? t("sidebar.pinned") : t(RECENT_SECTION_LABELS[row.section]);
      return (
        <div className="session-tree-row session-tree-pinned-header" style={style} data-row-key={row.key}>
          <button
            type="button"
            className="session-tree-pinned-toggle"
            aria-expanded={!row.collapsed}
            onClick={() => {
              if (row.kind === "pinned-header") handlers.current.onTogglePinned();
              else handlers.current.onToggleRecentSection?.(row.section);
            }}
          >
            <ChevronIcon size={12} strokeWidth={3} className={`session-tree-chevron${row.collapsed ? "" : " is-open"}`} />
            <span className="session-tree-pinned-label">{label}</span>
            <span className="session-tree-pinned-count">· {row.count}</span>
            {row.collapsed && row.running > 0 && (
              <span
                className="session-tree-pinned-dot is-running"
                role="img"
                title={t("sidebar.agentRunning")}
                aria-label={`${t("sidebar.agentRunning")} (${row.running})`}
              />
            )}
            {row.collapsed && row.awaiting > 0 && (
              <span
                className="session-tree-pinned-dot is-awaiting"
                role="img"
                title={t("sidebar.agentAwaitingInput")}
                aria-label={`${t("sidebar.agentAwaitingInput")} (${row.awaiting})`}
              />
            )}
            {row.collapsed && row.unread > 0 && (
              <span
                className="session-tree-pinned-dot is-unread"
                role="img"
                title={t("sidebar.newSessionActivity")}
                aria-label={`${t("sidebar.newSessionActivity")} (${row.unread})`}
              />
            )}
          </button>
        </div>
      );
    }
    case "projects-more":
    case "pinned-more":
    case "group-more": {
      return (
        <div className="session-tree-row session-tree-more" style={style} data-row-key={row.key}>
          {row.hidden > 0 && (
            <button
              type="button"
              className="session-tree-more-toggle"
              data-more-action="more"
              onClick={(event) => onMoreAction(row, "more", event.currentTarget)}
            >
              {t(row.kind === "projects-more" ? "sidebar.showMoreProjects" : "sidebar.showMore", { count: row.hidden })}
            </button>
          )}
          {row.kind !== "projects-more" && row.canShowLess && (
            <button
              type="button"
              className="session-tree-more-toggle"
              data-more-action="less"
              onClick={(event) => onMoreAction(row, "less", event.currentTarget)}
            >
              {t("sidebar.showLess")}
            </button>
          )}
        </div>
      );
    }
    case "group-empty":
      return (
        <div className="session-tree-row session-tree-group-empty" style={style} data-row-key={row.key}>
          <span className="session-tree-group-empty-label">{t("sidebar.noLiveSessions")}</span>
          {!row.project.pinned && (
            <button
              type="button"
              className="session-tree-more-toggle"
              onClick={() => handlers.current.onPinEmptyGroup(row.project)}
            >
              {t("sidebar.pinToKeep")}
            </button>
          )}
        </div>
      );
    case "footer-open":
      return (
        <div className="session-tree-row session-tree-footer" style={style} data-row-key={row.key}>
          <button
            type="button"
            className="session-tree-footer-button"
            onClick={(event) => handlers.current.onOpenOtherProject(event.currentTarget)}
          >
            <FolderPlusIcon size={12} />
            <span className="session-tree-footer-label">{t("sidebar.openOtherProject")}</span>
          </button>
        </div>
      );
    case "footer-archived":
      return (
        <div className="session-tree-row session-tree-footer" style={style} data-row-key={row.key}>
          <button type="button" className="session-tree-footer-button" onClick={() => handlers.current.onOpenArchive()}>
            <ArchiveIcon size={12} />
            <span className="session-tree-footer-label">{t("sidebar.archivedCount", { count: row.count })}</span>
            <ChevronIcon size={10} className="session-tree-footer-chevron" />
          </button>
        </div>
      );
  }
});

/**
 * An archive view's project header: a main group's header (chevron, name;
 * the current project in `--text`) with its count, and ⋯ for the project's
 * archived sessions. No "+", no pin, no drag: the archive keeps no order.
 */
export const ArchiveGroupRowView = memo(function ArchiveGroupRowView({
  row,
  top,
  height,
  menuOpen,
  handlers,
}: {
  row: Extract<SidebarRow, { kind: "archive-group" }>;
  top: number;
  height: number;
  menuOpen: boolean;
  handlers: Handlers;
}) {
  const { t } = useI18n();
  const { project, expanded } = row;
  const className = [
    "session-tree-row session-tree-group session-tree-archive-group",
    project.current ? "is-current" : "",
    menuOpen ? "is-active" : "",
  ].filter(Boolean).join(" ");
  return (
    <div
      className={className}
      style={rowStyle(top, height)}
      data-row-key={row.key}
      onContextMenu={(event) => handlers.current.onArchiveGroupContextMenu?.(project, event)}
    >
      <button
        type="button"
        className="session-tree-group-toggle"
        aria-expanded={expanded}
        title={project.root}
        onClick={(event) => handlers.current.onToggleArchiveGroup?.(project.key, event.altKey)}
      >
        <ProjectFolderIcon size={14} className="session-tree-group-folder" />
        <span className="session-tree-group-name">{project.name}</span>
        <span className="session-tree-archive-group-count">· {row.count}</span>
        <span className="session-tree-group-end">
          <ChevronIcon size={12} strokeWidth={2} className={`session-tree-chevron session-tree-group-chevron${expanded ? " is-open" : ""}`} />
        </span>
      </button>
      <span className="session-tree-group-actions">
        <button
          type="button"
          className={`session-tree-group-action${menuOpen ? " is-active" : ""}`}
          aria-label={t("sidebar.archivedProjectActions", { name: project.name })}
          title={t("sidebar.archivedProjectActions", { name: project.name })}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={(event) => {
            event.stopPropagation();
            handlers.current.onArchiveGroupMenu?.(project, event.currentTarget);
          }}
        >
          <MoreIcon size={13} />
        </button>
      </span>
    </div>
  );
});

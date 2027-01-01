import { useLayoutEffect, useRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { IconButton } from "@pi-web-desktop/ui/ui";
import { MentionPathIcon, MoreIcon } from "@pi-web-desktop/ui/SidebarIcons";
import type { GitFileStatus, GitFileStatusKind } from "@pi-web-desktop/contracts/git-changes";
import type { MessageKey, Translate } from "@pi-web-desktop/i18n/types";
import type { SidebarMenuAnchor } from "../../sidebar/SidebarMenu";

type OpenMenu = (anchor: SidebarMenuAnchor, opener: HTMLElement | null) => void;

function anchorOf(element: HTMLElement): SidebarMenuAnchor {
  return { kind: "rect", rect: element.getBoundingClientRect(), align: "end" };
}

// Navigate only the mounted rows. Collapsed folders, unloaded entries and filtered
// results need no second tree model or keyboard-specific copies of the data.
export function FileTree({ label, children }: { label: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const last = useRef<HTMLElement | null>(null);
  // Removing a focused row on refresh may not fire blur.
  useLayoutEffect(() => {
    if (root.current && !root.current.contains(document.activeElement)) root.current.tabIndex = 0;
  });
  return (
    <div
      ref={root}
      role="tree"
      aria-label={label}
      tabIndex={0}
      onFocus={(event) => {
        const tree = event.currentTarget;
        if (event.target !== tree) return;
        const item = last.current && tree.contains(last.current) ? last.current
          : tree.querySelector<HTMLElement>('[role="treeitem"][aria-current="true"]') ?? tree.querySelector<HTMLElement>('[role="treeitem"]');
        item?.focus();
      }}
      onKeyDown={(event) => {
        const item = event.target as HTMLElement;
        if (item.getAttribute("role") !== "treeitem" || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
        if (!["Home", "End", "ArrowUp", "ArrowDown", "ArrowRight", "ArrowLeft", "Enter", " "].includes(event.key)) return;
        event.preventDefault();
        const expanded = item.getAttribute("aria-expanded");
        if (event.key === "Enter" || event.key === " " || (event.key === "ArrowRight" && expanded === "false")
          || (event.key === "ArrowLeft" && expanded === "true")) {
          item.click();
          return;
        }
        const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="treeitem"]'));
        const i = rows.indexOf(item);
        const level = (row: HTMLElement) => Number(row.getAttribute("aria-level"));
        switch (event.key) {
          case "Home": rows[0]?.focus(); break;
          case "End": rows.at(-1)?.focus(); break;
          case "ArrowUp": rows[i - 1]?.focus(); break;
          case "ArrowDown": rows[i + 1]?.focus(); break;
          case "ArrowRight":
            if (expanded === "true" && rows[i + 1] && level(rows[i + 1]) > level(item)) rows[i + 1].focus();
            break;
          case "ArrowLeft":
            for (let index = i - 1; index >= 0; index--) {
              if (level(rows[index]) < level(item)) { rows[index].focus(); break; }
            }
            break;
        }
      }}
      onFocusCapture={(event) => {
        const item = event.target as HTMLElement;
        if (item.getAttribute("role") === "treeitem") {
          event.currentTarget.tabIndex = -1;
          last.current = item;
        }
      }}
      onBlurCapture={(event) => { event.currentTarget.tabIndex = 0; }}
    >
      {children}
    </div>
  );
}

interface RowProps extends ComponentPropsWithoutRef<"div"> {
  depth: number;
  expanded?: boolean;
  openMenu?: OpenMenu;
  menuOpen?: boolean;
}

export function FileTreeRow({ depth, expanded, openMenu, menuOpen, style, ...props }: RowProps) {
  return (
    <div
      {...props}
      role="treeitem"
      aria-level={depth + 1}
      aria-selected={props["aria-current"] === true}
      aria-expanded={expanded}
      aria-keyshortcuts={openMenu ? "Shift+F10" : undefined}
      tabIndex={-1}
      className={`workspace-nav-row file-tree-row${menuOpen ? " is-menu-open" : ""}`}
      style={{ paddingInlineStart: 8 + depth * 14, ...style }}
      onContextMenu={openMenu && ((event) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.clientX === 0 && event.clientY === 0) openMenu(anchorOf(event.currentTarget), event.currentTarget);
        else openMenu({ kind: "point", x: event.clientX, y: event.clientY }, null);
      })}
      onKeyDown={openMenu && ((event) => {
        if (event.target !== event.currentTarget || !(event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey))) return;
        event.preventDefault();
        event.stopPropagation();
        openMenu(anchorOf(event.currentTarget), event.currentTarget);
      })}
    />
  );
}

export function FileChevron({ open }: { open?: boolean }) {
  if (open === undefined) return <span className="w-2.5 shrink-0" />;
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
      className={`shrink-0 text-text-dim motion-safe:transition-transform${open ? " rotate-90" : ""}`} aria-hidden="true">
      <polyline points="3 2 7 5 3 8" />
    </svg>
  );
}

export function FileActions({ openMenu, menuOpen, mobile, change, onMention, t }: {
  openMenu?: OpenMenu;
  menuOpen?: boolean;
  mobile?: boolean;
  change?: boolean;
  onMention?: () => void;
  t: Translate;
}) {
  return (
    <span className="file-tree-actions">
      {onMention && (!mobile || change) && (
        <IconButton
          className={`file-tree-action file-tree-wide-action ${change ? "file-tree-change-mention" : "file-tree-quick-action"}`}
          tabIndex={mobile ? undefined : -1}
          onClick={(event) => { event.stopPropagation(); onMention(); }}
          title={t("files.insertPath")}
          aria-label={t("files.insertPath")}
        >
          <MentionPathIcon />
        </IconButton>
      )}
      {openMenu && (
        <IconButton
          className={`file-tree-action file-tree-more-action${menuOpen ? " is-active" : ""}`}
          tabIndex={mobile ? undefined : -1}
          aria-haspopup="menu"
          aria-expanded={!!menuOpen}
          onClick={(event) => {
            event.stopPropagation();
            openMenu(anchorOf(event.currentTarget), event.currentTarget);
          }}
          title={t("files.more")}
          aria-label={t("files.more")}
        >
          <MoreIcon size={14} />
        </IconButton>
      )}
    </span>
  );
}

const STATUS_KEYS = {
  modified: "files.modified", added: "files.added", deleted: "files.deleted",
  renamed: "files.renamed", untracked: "files.untracked", conflict: "files.conflict",
} satisfies Record<GitFileStatusKind, MessageKey>;

export function GitStatusBadge({ status, t }: { status: GitFileStatus; t: Translate }) {
  const label = t(STATUS_KEYS[status.status]);
  return (
    <span title={label} aria-label={label} className="inline-flex w-3.5 shrink-0 justify-center font-mono text-[11px] font-medium"
      style={{ color: `var(--git-${status.status})` }}>
      {status.code}
    </span>
  );
}

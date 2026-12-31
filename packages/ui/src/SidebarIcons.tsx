import type { ReactNode } from "react";

/**
 * Small stroke icons for the session sidebar: rows, group headers, menus and
 * the files tab. One 24 grid, stroked with `currentColor`, so the parent's
 * color (muted, dim, accent, danger) decides how they look. Decorative by
 * default (`aria-hidden`); pass `label` when the icon is the only thing that
 * says what it means (the running spinner in a row's status slot).
 */
export interface SidebarIconProps {
  /** Rendered width and height in px. */
  size?: number;
  className?: string;
  /** Accessible name; makes the icon an image instead of decoration. */
  label?: string;
}

function SidebarIcon({ size = 13, className, label, strokeWidth = 2, children }: SidebarIconProps & { strokeWidth?: number; children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {children}
    </svg>
  );
}

export function PlusIcon(props: SidebarIconProps) {
  return <SidebarIcon {...props}><path d="M12 5v14M5 12h14" /></SidebarIcon>;
}

/** Horizontal dots: the "⋯" of a row or group. */
export function MoreIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </SidebarIcon>
  );
}

export function ArchiveIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <rect x="3" y="4" width="18" height="5" rx="1" />
      <path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9" />
      <path d="M10 13h4" />
    </SidebarIcon>
  );
}

export function RestoreIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </SidebarIcon>
  );
}

export function PinIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <path d="M12 17v5" />
      <path d="M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.8l-1.8-.9a2 2 0 0 1-1.1-1.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </SidebarIcon>
  );
}

export function PinOffIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <path d="M12 17v5" />
      <path d="M15 9.3V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8.5" />
      <path d="m2 2 20 20" />
      <path d="M9 9v1.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h11" />
    </SidebarIcon>
  );
}

/**
 * Points right; a class on it turns it down for an expanded section. Section
 * headers pass `strokeWidth={3}`: at their 12px that is a 1.5px line, as
 * firm as their bold label. Elsewhere (menus, the archive's Back, the
 * pickers) it keeps the stroke of the icons beside it.
 */
export function ChevronIcon({ strokeWidth, ...props }: SidebarIconProps & { strokeWidth?: number }) {
  return <SidebarIcon {...props} strokeWidth={strokeWidth}><path d="m9 6 6 6-6 6" /></SidebarIcon>;
}

export function BranchIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <line x1="6" y1="3" x2="6" y2="15" />
      <circle cx="18" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M18 9a9 9 0 0 1-9 9" />
    </SidebarIcon>
  );
}

/** Two branches from one stem: a row's "Fork" (BranchIcon stands for a worktree's branch). */
export function ForkIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <circle cx="6" cy="5" r="2.5" />
      <circle cx="18" cy="5" r="2.5" />
      <circle cx="12" cy="19" r="2.5" />
      <path d="M6 7.5v1.5a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V7.5" />
      <path d="M12 12v4.5" />
    </SidebarIcon>
  );
}

/** An arrow leaving a box: a session row's "Open in new tab" (a browser tab, not a copy). */
export function OpenInNewTabIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <path d="M14 4h6v6" />
      <path d="M20 4 11 13" />
      <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
    </SidebarIcon>
  );
}

export function TrashIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <path d="M3 6h18" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </SidebarIcon>
  );
}

export function PencilIcon(props: SidebarIconProps) {
  return <SidebarIcon {...props}><path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /></SidebarIcon>;
}

/** Filled dot: "mark as unread". */
export function DotIcon(props: SidebarIconProps) {
  return <SidebarIcon {...props}><circle cx="12" cy="12" r="4.5" fill="currentColor" stroke="none" /></SidebarIcon>;
}

/** Hollow dot: "mark as read". */
export function DotOutlineIcon(props: SidebarIconProps) {
  return <SidebarIcon {...props}><circle cx="12" cy="12" r="4.5" /></SidebarIcon>;
}

export function CheckIcon(props: SidebarIconProps) {
  return <SidebarIcon {...props}><path d="M20 6 9 17l-5-5" /></SidebarIcon>;
}

export function CloseIcon(props: SidebarIconProps) {
  return <SidebarIcon {...props}><path d="M18 6 6 18M6 6l12 12" /></SidebarIcon>;
}

export function FolderIcon(props: SidebarIconProps) {
  return <SidebarIcon {...props}><path d="M3 8a2 2 0 0 1 2-2h3.4l1.9 1.9H19a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /></SidebarIcon>;
}

/** Open folder glyph matching the Figma project row icon (`icon/folder-open`). */
export function ProjectFolderIcon({ size = 14, className, label }: SidebarIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth={0.933333}
      strokeLinejoin="round"
      className={className}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <path d="M3.5 8.16667L4.375 6.475C4.47013 6.28608 4.61482 6.12658 4.79361 6.01355C4.97239 5.90053 5.17854 5.83823 5.39 5.83333H11.6667M11.6667 5.83333C11.8449 5.83302 12.0208 5.87355 12.181 5.9518C12.3411 6.03005 12.4812 6.14395 12.5904 6.28476C12.6997 6.42556 12.7752 6.58953 12.8113 6.76407C12.8473 6.93862 12.8429 7.1191 12.7983 7.29167L11.9 10.7917C11.835 11.0434 11.6878 11.2662 11.4817 11.4248C11.2756 11.5833 11.0225 11.6684 10.7625 11.6667H2.33333C2.02391 11.6667 1.72717 11.5437 1.50838 11.325C1.28958 11.1062 1.16667 10.8094 1.16667 10.5V2.91667C1.16667 2.60725 1.28958 2.3105 1.50838 2.09171C1.72717 1.87292 2.02391 1.75 2.33333 1.75H4.60833C4.80345 1.74809 4.99593 1.79514 5.16816 1.88686C5.34038 1.97858 5.48686 2.11203 5.59417 2.275L6.06667 2.975C6.1729 3.13631 6.31751 3.26872 6.48754 3.36035C6.65757 3.45198 6.84769 3.49997 7.04083 3.5H10.5C10.8094 3.5 11.1062 3.62292 11.325 3.84171C11.5437 4.0605 11.6667 4.35725 11.6667 4.66667V5.83333Z" />
    </svg>
  );
}

/** Compose / new-session icon matching the Figma sidebar header (`icon/new-chat`). */
export function NewChatIcon({ size = 15, className, label }: SidebarIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 15 15"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.0625}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <path d="M7.5 1.875H3.125C2.79348 1.875 2.47554 2.0067 2.24112 2.24112C2.0067 2.47554 1.875 2.79348 1.875 3.125V11.875C1.875 12.2065 2.0067 12.5245 2.24112 12.7589C2.47554 12.9933 2.79348 13.125 3.125 13.125H11.875C12.2065 13.125 12.5245 12.9933 12.7589 12.7589C12.9933 12.5245 13.125 12.2065 13.125 11.875V7.5" />
      <path d="M11.4844 1.64062C11.733 1.39198 12.0702 1.2523 12.4219 1.2523C12.7735 1.2523 13.1107 1.39198 13.3594 1.64062C13.608 1.88927 13.7477 2.22649 13.7477 2.57812C13.7477 2.92976 13.608 3.26698 13.3594 3.51562L7.5 9.375L5 10L5.625 7.5L11.4844 1.64062Z" />
    </svg>
  );
}

/** Collapse-sidebar panel icon matching the Figma sidebar header (`icon/panel`). */
export function PanelLeftIcon({ size = 15, className, label }: SidebarIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 15 15"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.0625}
      className={className}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <path d="M3.75 1.875H11.25C12.2855 1.875 13.125 2.71447 13.125 3.75V11.25C13.125 12.2855 12.2855 13.125 11.25 13.125H3.75C2.71447 13.125 1.875 12.2855 1.875 11.25V3.75C1.875 2.71447 2.71447 1.875 3.75 1.875Z" />
      <path d="M5.625 1.875V13.125" />
    </svg>
  );
}

export function FileIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
      <path d="M14 3v5h5" />
    </SidebarIcon>
  );
}

export function FolderPlusIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <path d="M3 8a2 2 0 0 1 2-2h3.4l1.9 1.9H19a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
      <path d="M12 11v5M9.5 13.5h5" />
    </SidebarIcon>
  );
}

/** The folder with an arrow out of it: in the OS file manager, outside Pi Web. */
export function FolderOpenIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <path d="M21 12.5V9.9a2 2 0 0 0-2-2h-8.7L8.4 6H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h7" />
      <path d="M16 19h5m0 0v-5m0 5-6-6" />
    </SidebarIcon>
  );
}

export function TerminalIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <polyline points="4 17 10 11 4 5" />
      <line x1="12" y1="19" x2="20" y2="19" />
    </SidebarIcon>
  );
}

export function ClockIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </SidebarIcon>
  );
}

export function SearchIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </SidebarIcon>
  );
}

export function UploadIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m17 8-5-5-5 5" />
      <path d="M12 3v12" />
    </SidebarIcon>
  );
}

export function DownloadIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m7 10 5 5 5-5" />
      <path d="M12 15V3" />
    </SidebarIcon>
  );
}

export function CopyIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </SidebarIcon>
  );
}

export function RefreshIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </SidebarIcon>
  );
}

/** Git changes: a commit on a line. */
export function ChangesIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <circle cx="12" cy="12" r="3" />
      <path d="M3 12h6M15 12h6" />
    </SidebarIcon>
  );
}

/** What the file tree lists: the files tab's ignored-files switch. */
export function EyeIcon(props: SidebarIconProps) {
  return (
    <SidebarIcon {...props}>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </SidebarIcon>
  );
}

export function MessageIcon(props: SidebarIconProps) {
  return <SidebarIcon {...props}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></SidebarIcon>;
}

/** "@ mention in chat": the files tab's and the file viewer's insert-a-reference button. */
/**
 * The file tree's quick Mention: the @ followed by two text lines ("@path"),
 * wider than the square icons so its button is an easier target. The same
 * 24-high grid, 40 wide.
 */
export function MentionPathIcon({ size = 13, className }: { size?: number; className?: string }) {
  return (
    <svg width={Math.round((size * 40) / 24)} height={size} viewBox="0 0 40 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <circle cx="12" cy="12" r="4" />
      <path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8" />
      <path d="M28 9h10M28 15h7" />
    </svg>
  );
}

export function MentionIcon({ size = 11, ...props }: SidebarIconProps) {
  return (
    <SidebarIcon {...props} size={size} strokeWidth={2.2}>
      <circle cx="12" cy="12" r="4" />
      <path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8" />
    </SidebarIcon>
  );
}

/**
 * The running-agent spinner. It turns through the `sidebar-spin` class
 * (apps/web/src/styles/sidebar-menu.css), which stands still under prefers-reduced-motion.
 */
export function SpinnerIcon({ className, ...props }: SidebarIconProps) {
  return (
    <SidebarIcon {...props} strokeWidth={2.8} className={className ? `sidebar-spin ${className}` : "sidebar-spin"}>
      <path d="M21 12a9 9 0 1 1-3.8-7.4" />
    </SidebarIcon>
  );
}

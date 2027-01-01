import type { ReactNode, Ref } from "react";

/** An action under the project and worktree picker in the Files tab. */
export function ToolbarIconButton({
  ref,
  onClick,
  title,
  disabled,
  pressed,
  expanded,
  done,
  className,
  children,
}: {
  ref?: Ref<HTMLButtonElement>;
  onClick: () => void;
  title: string;
  disabled?: boolean;
  /** A toggle's state: shown pressed (accent) and exposed as aria-pressed. */
  pressed?: boolean;
  /** Whether the upload menu is open. */
  expanded?: boolean;
  /** Brief confirmation after an action (refresh). */
  done?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      aria-expanded={expanded}
      aria-haspopup={expanded === undefined ? undefined : "menu"}
      className={`sidebar-tool-button${pressed || expanded ? " is-active" : ""}${done ? " is-done" : ""}${className ? ` ${className}` : ""}`}
    >
      {children}
    </button>
  );
}

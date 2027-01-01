"use client";

import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import type { ComponentPropsWithoutRef, HTMLAttributes, Ref } from "react";
import { cn } from "../lib/cn.ts";

export const Dialog = BaseDialog.Root;
export const DialogTrigger = BaseDialog.Trigger;
export const DialogClose = BaseDialog.Close;

export function DialogPortal({
  children,
  ...props
}: ComponentPropsWithoutRef<typeof BaseDialog.Portal>) {
  if (typeof document === "undefined") return <>{children}</>;
  return <BaseDialog.Portal {...props}>{children}</BaseDialog.Portal>;
}

export interface DialogBackdropProps extends Omit<ComponentPropsWithoutRef<typeof BaseDialog.Backdrop>, "className"> {
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

export function DialogBackdrop({ className, ref, ...props }: DialogBackdropProps) {
  const classes = cn("fixed inset-0 z-50 bg-black/50 motion-open-backdrop", className);
  if (typeof document === "undefined") {
    return <div ref={ref} role="presentation" data-slot="dialog-backdrop" className={classes} />;
  }
  return (
    <BaseDialog.Backdrop
      ref={ref}
      data-slot="dialog-backdrop"
      className={classes}
      {...props}
    />
  );
}

export interface DialogPopupProps extends Omit<ComponentPropsWithoutRef<typeof BaseDialog.Popup>, "className"> {
  className?: string;
  viewportClassName?: string;
  ref?: Ref<HTMLDivElement>;
}

export function DialogPopup({ className, viewportClassName, ref, ...props }: DialogPopupProps) {
  const classes = cn(
    "relative w-full max-w-[calc(100%-2rem)] rounded-xl border border-border bg-card text-card-foreground shadow-xl outline-none motion-open-dialog",
    className,
  );
  if (typeof document === "undefined") {
    const {
      "aria-label": ariaLabel,
      "aria-labelledby": ariaLabelledby,
      "aria-describedby": ariaDescribedby,
      children,
    } = props;
    return (
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledby}
        aria-describedby={ariaDescribedby}
        tabIndex={-1}
        data-slot="dialog-popup"
        className={classes}
      >
        {children}
      </div>
    );
  }
  return (
    <BaseDialog.Viewport
      data-slot="dialog-viewport"
      className={cn("fixed inset-0 z-50 flex items-center justify-center p-2", viewportClassName)}
    >
      <BaseDialog.Popup
        ref={ref}
        data-slot="dialog-popup"
        className={classes}
        {...props}
      />
    </BaseDialog.Viewport>
  );
}

export function DialogHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex items-center justify-between gap-2 border-b border-border px-4 py-3", className)}
      {...props}
    />
  );
}

export function DialogTitle({
  className,
  ...props
}: Omit<ComponentPropsWithoutRef<typeof BaseDialog.Title>, "className"> & { className?: string }) {
  return (
    <BaseDialog.Title
      data-slot="dialog-title"
      className={cn("text-sm font-semibold text-foreground", className)}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: Omit<ComponentPropsWithoutRef<typeof BaseDialog.Description>, "className"> & { className?: string }) {
  return (
    <BaseDialog.Description
      data-slot="dialog-description"
      className={cn("text-xs text-muted-foreground", className)}
      {...props}
    />
  );
}

export function DialogFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("flex items-center justify-end gap-2 border-t border-border px-4 py-3", className)}
      {...props}
    />
  );
}

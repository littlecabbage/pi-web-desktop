"use client";

import { Progress as BaseProgress } from "@base-ui/react/progress";
import type { ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { Button, type ButtonProps } from "./button.tsx";

/** The same hit area and focus ring in the explorer, viewer and session rail. */
export function IconButton({ className, size = "icon", variant = "ghost", ...props }: ButtonProps) {
  return (
    <Button {...props} variant={variant} size={size}
      className={cn("aria-expanded:bg-accent-surface aria-pressed:bg-accent-surface aria-pressed:text-foreground", className)} />
  );
}

export function PanelState({ tone = "muted", children, className }: {
  tone?: "muted" | "loading" | "error";
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      data-slot="panel-state"
      className={cn(
        "flex min-w-0 flex-col gap-2 px-3 py-4 text-[calc(12px+var(--ui-font-size-offset,0px))] leading-relaxed wrap-anywhere",
        tone === "error" ? "text-danger" : "text-muted-foreground",
        className,
      )}
    >
      {tone === "loading" && (
        <div aria-hidden="true" className="grid gap-2 motion-safe:animate-pulse">
          <span className="h-2 w-3/4 rounded-full bg-sidebar-selected" />
          <span className="h-2 w-1/2 rounded-full bg-sidebar-selected" />
        </div>
      )}
      {children}
    </div>
  );
}

export function Progress({ value, className, "aria-label": label }: {
  value: number | null;
  className?: string;
  "aria-label": string;
}) {
  return (
    <BaseProgress.Root value={value} aria-label={label} className={cn("w-full", className)}>
      <BaseProgress.Track className="h-1 overflow-hidden rounded-full bg-sidebar-selected">
        <BaseProgress.Indicator className="h-full rounded-full bg-primary motion-safe:transition-[width] data-[indeterminate]:motion-safe:animate-pulse" />
      </BaseProgress.Track>
    </BaseProgress.Root>
  );
}

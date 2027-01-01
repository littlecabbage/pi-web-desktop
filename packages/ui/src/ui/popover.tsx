"use client";

import { Popover as BasePopover } from "@base-ui/react/popover";
import type { ComponentPropsWithoutRef, Ref } from "react";
import { cn } from "../lib/cn.ts";

export const Popover = BasePopover.Root;
export const PopoverTrigger = BasePopover.Trigger;
export const PopoverPortal = BasePopover.Portal;
export const PopoverClose = BasePopover.Close;
export const PopoverPositioner = BasePopover.Positioner;

export interface PopoverPopupProps extends Omit<ComponentPropsWithoutRef<typeof BasePopover.Popup>, "className"> {
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

export function PopoverPopup({ className, ref, ...props }: PopoverPopupProps) {
  return (
    <BasePopover.Popup
      ref={ref}
      data-slot="popover-popup"
      className={cn(
        "z-50 rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-lg outline-none motion-open-popover",
        className,
      )}
      {...props}
    />
  );
}

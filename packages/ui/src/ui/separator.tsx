"use client";

import { Separator as BaseSeparator } from "@base-ui/react/separator";
import type { ComponentPropsWithoutRef, Ref } from "react";
import { cn } from "../lib/cn.ts";

export interface SeparatorProps extends Omit<ComponentPropsWithoutRef<typeof BaseSeparator>, "className"> {
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

export function Separator({ className, orientation = "horizontal", ref, ...props }: SeparatorProps) {
  return (
    <BaseSeparator
      ref={ref}
      orientation={orientation}
      data-slot="separator"
      className={cn(
        "shrink-0 bg-border",
        orientation === "horizontal" ? "h-px w-full" : "h-full w-px",
        className,
      )}
      {...props}
    />
  );
}

"use client";

import { Switch as BaseSwitch } from "@base-ui/react/switch";
import type { ComponentPropsWithoutRef, Ref } from "react";
import { cn } from "../lib/cn.ts";

export interface SwitchProps extends Omit<ComponentPropsWithoutRef<typeof BaseSwitch.Root>, "className"> {
  className?: string;
  ref?: Ref<HTMLElement>;
}

export function Switch({ className, ref, ...props }: SwitchProps) {
  return (
    <BaseSwitch.Root
      ref={ref}
      nativeButton
      render={<button type="button" />}
      data-slot="switch"
      className={cn(
        "peer inline-flex h-[18px] w-[32px] shrink-0 cursor-pointer items-center rounded-full border border-border bg-bg-panel p-[2px] transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-45 data-[checked]:border-primary data-[checked]:bg-primary",
        className,
      )}
      {...props}
    >
      <BaseSwitch.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block h-3 w-3 rounded-full bg-text-muted transition-transform data-[checked]:translate-x-[14px] data-[checked]:bg-primary-foreground"
      />
    </BaseSwitch.Root>
  );
}

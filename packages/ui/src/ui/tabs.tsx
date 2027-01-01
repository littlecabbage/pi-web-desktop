"use client";

import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import type { ComponentPropsWithoutRef, Ref } from "react";
import { cn } from "../lib/cn.ts";

export const Tabs = BaseTabs.Root;
export const TabsPanel = BaseTabs.Panel;

export interface TabsListProps extends Omit<ComponentPropsWithoutRef<typeof BaseTabs.List>, "className"> {
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

export function TabsList({ className, ref, ...props }: TabsListProps) {
  return (
    <BaseTabs.List
      ref={ref}
      data-slot="tabs-list"
      className={cn(
        "inline-flex items-center gap-0.5 rounded-lg border border-border bg-secondary p-0.5 text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export interface TabsTabProps extends Omit<ComponentPropsWithoutRef<typeof BaseTabs.Tab>, "className"> {
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}

export function TabsTab({ className, ref, ...props }: TabsTabProps) {
  return (
    <BaseTabs.Tab
      ref={ref}
      data-slot="tabs-tab"
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-45 data-[selected]:bg-background data-[selected]:text-foreground data-[selected]:shadow-xs",
        className,
      )}
      {...props}
    />
  );
}

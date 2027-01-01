"use client";

import { Menu as BaseMenu } from "@base-ui/react/menu";
import type { ComponentPropsWithoutRef, Ref } from "react";
import { cn } from "../lib/cn.ts";

export const Menu = BaseMenu.Root;
export const MenuTrigger = BaseMenu.Trigger;
export const MenuPortal = BaseMenu.Portal;
export const MenuPositioner = BaseMenu.Positioner;
export const MenuCheckboxItemIndicator = BaseMenu.CheckboxItemIndicator;
export const MenuGroup = BaseMenu.Group;
export const MenuSubmenuRoot = BaseMenu.SubmenuRoot;
export const MenuSubmenuTrigger = BaseMenu.SubmenuTrigger;

export interface MenuPopupProps extends Omit<ComponentPropsWithoutRef<typeof BaseMenu.Popup>, "className"> {
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

export function MenuPopup({ className, ref, ...props }: MenuPopupProps) {
  return (
    <BaseMenu.Popup
      ref={ref}
      data-slot="menu-popup"
      className={cn(
        "z-50 min-w-[160px] rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg outline-none motion-open-popover",
        className,
      )}
      {...props}
    />
  );
}

export interface MenuItemProps extends Omit<ComponentPropsWithoutRef<typeof BaseMenu.Item>, "className"> {
  className?: string;
  destructive?: boolean;
  ref?: Ref<HTMLDivElement>;
}

function menuItemClasses(className?: string, destructive = false) {
  return cn(
    "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-45",
    destructive
      ? "text-danger data-[highlighted]:bg-danger/10"
      : "text-foreground data-[highlighted]:bg-muted",
    className,
  );
}

export function MenuItem({ className, destructive, ref, ...props }: MenuItemProps) {
  return (
    <BaseMenu.Item
      ref={ref}
      data-slot="menu-item"
      className={menuItemClasses(className, destructive)}
      {...props}
    />
  );
}

export function MenuCheckboxItem({
  className,
  ...props
}: Omit<ComponentPropsWithoutRef<typeof BaseMenu.CheckboxItem>, "className"> & { className?: string }) {
  return (
    <BaseMenu.CheckboxItem
      data-slot="menu-checkbox-item"
      className={menuItemClasses(className)}
      {...props}
    />
  );
}

export function MenuSeparator({
  className,
  ...props
}: Omit<ComponentPropsWithoutRef<typeof BaseMenu.Separator>, "className"> & { className?: string }) {
  return (
    <BaseMenu.Separator
      data-slot="menu-separator"
      className={cn("my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

export function MenuGroupLabel({
  className,
  ...props
}: Omit<ComponentPropsWithoutRef<typeof BaseMenu.GroupLabel>, "className"> & { className?: string }) {
  return (
    <BaseMenu.GroupLabel
      data-slot="menu-group-label"
      className={cn("px-2 py-1 text-[11px] font-medium text-muted-foreground", className)}
      {...props}
    />
  );
}

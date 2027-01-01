import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from "react";
import type { SidebarMenuAnchor } from "./SidebarMenu";
import type { SessionTreeProps } from "./tree-types";

export function isImeKey(event: ReactKeyboardEvent): boolean {
  return event.nativeEvent.isComposing || event.keyCode === 229;
}

export function anchorOf(button: HTMLElement): SidebarMenuAnchor {
  const rect = button.getBoundingClientRect();
  return { kind: "rect", rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }, align: "end" };
}

export type Handlers = RefObject<SessionTreeProps>;

export function rowStyle(top: number, height: number) {
  return { top, height };
}

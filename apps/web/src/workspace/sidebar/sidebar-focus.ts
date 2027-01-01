import { focusIfLost, type FocusDocument } from "@web/platform/stacked-dialog";
import type { SidebarMenuAnchor } from "./SidebarMenu";

/** The element that has focus, for the folder picker to give it back to (Ctrl+Alt+N's composer). */
export function focusedElement(): HTMLElement | null {
  const active = document.activeElement;
  return active instanceof HTMLElement && active !== document.body ? active : null;
}

/**
 * focusIfLost, also when focus is still on an element that is no longer
 * rendered (in a view just hidden) or inert (in a view sliding away, or
 * covered by one sliding in): browsers move it to <body> only at their next
 * rendering update, so it does not count as lost yet.
 */
export function focusIfHidden(target: HTMLElement | null): void {
  const active = document.activeElement;
  if (target && active instanceof HTMLElement && active !== document.body && (active.getClientRects().length === 0 || active.closest("[inert]") !== null)) {
    target.focus({ preventScroll: true });
    return;
  }
  focusIfLost(document, target);
}

/** The key nearest `key` in its group that is still enabled, the next one first. */
export function nearestEnabledKey(key: Element): HTMLButtonElement | null {
  const enabled = (element: Element | null): element is HTMLButtonElement => element?.tagName === "BUTTON" && !(element as HTMLButtonElement).disabled;
  for (let next = key.nextElementSibling; next; next = next.nextElementSibling) if (enabled(next)) return next;
  for (let previous = key.previousElementSibling; previous; previous = previous.previousElementSibling) if (enabled(previous)) return previous;
  return null;
}

/**
 * Hands the focus of a key just disabled to the nearest key still enabled
 * (else `fallback`). Focus still on the key counts as lost: current Chromium
 * (154) keeps a just-disabled element focused until its next rendering
 * update, after the layout effect that calls this, and only then blurs it to
 * the page (relatedTarget null; older builds blur it at once, which
 * focusIfLost covers). Focus the user put elsewhere stays. Returns whether
 * it moved focus.
 */
export function handOffDisabledKeyFocus(doc: FocusDocument, key: Element, fallback: HTMLElement | null): boolean {
  const target = nearestEnabledKey(key) ?? fallback;
  if (!target || doc.activeElement !== key) return focusIfLost(doc, target);
  target.focus({ preventScroll: true });
  return true;
}

/** A menu placed below (or above) a button, lined up with one of its edges. */
export function buttonAnchor(element: HTMLElement, align: "start" | "end"): SidebarMenuAnchor {
  const rect = element.getBoundingClientRect();
  return { kind: "rect", rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }, align };
}

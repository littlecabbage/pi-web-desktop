import { useCallback, useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes } from "react";
import { useBackToClose } from "@pi-web-desktop/component-sdk/useBackToClose";

// Match the session tree's touch thresholds, without starting a drag.
const HOLD_MS = 350;
const SLOP_PX = 8;

type Details = { address: string; anchor: HTMLElement; source: "press" | "focus" | "hover" };

export function detailsPosition(anchor: DOMRect, card: DOMRect, horizontal: boolean, width: number, height: number) {
  const gap = 12;
  const clamp = (value: number, max: number) => Math.max(8, Math.min(value, max - 8));
  let left = anchor.left + (anchor.width - card.width) / 2;
  let top = anchor.top + (anchor.height - card.height) / 2;
  if (horizontal) {
    top = anchor.bottom + gap;
    if (top + card.height + 8 > height) top = anchor.top - gap - card.height;
  } else {
    left = anchor.right + gap;
    if (left + card.width + 8 > width) left = anchor.left - gap - card.width;
  }
  return { left: clamp(left, width - card.width), top: clamp(top, height - card.height) };
}

export function useMachineDetails() {
  const [active, setActive] = useState<Details | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const press = useRef<{ id: number; x: number; y: number } | null>(null);
  const suppress = useRef<HTMLElement | null>(null);

  const cancel = useCallback(() => {
    clearTimeout(timer.current);
    press.current = null;
  }, []);
  const dismiss = useCallback(() => {
    cancel();
    setActive(null);
  }, [cancel]);
  useEffect(() => cancel, [cancel]);
  useBackToClose(!!active, dismiss);

  useLayoutEffect(() => {
    if (!active) return;
    const { anchor } = active;
    const el = card.current;
    if (!el) return;
    if (!anchor.isConnected || !anchor.parentElement) return dismiss();
    const horizontal = getComputedStyle(anchor.parentElement).flexDirection === "row";
    const { left, top } = detailsPosition(anchor.getBoundingClientRect(), el.getBoundingClientRect(),
      horizontal, window.innerWidth, window.innerHeight);
    el.style.left = left + "px";
    el.style.top = top + "px";
  });

  useEffect(() => {
    if (!active) return;
    const keydown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      dismiss();
    };
    const outside = (e: Event) => {
      if (e.target === window || !card.current?.contains(e.target as Node)) dismiss();
    };
    // The drawer stays mounted while closed. Don't leave a detached tooltip on screen.
    const observer = typeof IntersectionObserver === "function"
      ? new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) dismiss(); }) : null;
    observer?.observe(active.anchor);
    window.addEventListener("keydown", keydown, true);
    window.addEventListener("scroll", outside, true);
    window.addEventListener("resize", dismiss);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener("keydown", keydown, true);
      window.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", dismiss);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [active, dismiss]);

  function leaveHover() {
    cancel();
    if (active?.source === "hover") timer.current = setTimeout(dismiss, 140);
  }

  function bind(address: string): HTMLAttributes<HTMLElement> {
    return {
      onPointerEnter(e) {
        if (e.pointerType === "mouse") cancel();
      },
      onPointerLeave(e) {
        if (e.pointerType === "mouse") leaveHover();
      },
      onFocus(e) {
        if (!e.currentTarget.matches(":focus-visible")) return;
        cancel();
        setActive({ address, anchor: e.currentTarget, source: "focus" });
      },
      onBlur() { if (active?.source === "focus" && active.address === address) dismiss(); },
      onPointerDown(e) {
        dismiss();
        suppress.current = null;
        if (e.pointerType === "mouse" || !e.isPrimary || e.button !== 0) return;
        const anchor = e.currentTarget;
        press.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        timer.current = setTimeout(() => {
          suppress.current = anchor;
          setActive({ address, anchor, source: "press" });
        }, HOLD_MS);
      },
      onPointerMove(e) {
        // Opening the drawer can move the tab under a stationary pointer.
        // Only real mouse movement should start the hover delay.
        if (e.pointerType === "mouse") {
          const anchor = e.currentTarget;
          if (e.buttons || active?.anchor === anchor) return;
          cancel();
          timer.current = setTimeout(() => setActive({ address, anchor, source: "hover" }), 180);
          return;
        }
        const p = press.current;
        if (p?.id === e.pointerId && Math.hypot(p.x - e.clientX, p.y - e.clientY) > SLOP_PX) {
          suppress.current = e.currentTarget;
          dismiss();
        }
      },
      onPointerUp(e) { if (press.current?.id === e.pointerId) cancel(); },
      onPointerCancel: dismiss,
      onContextMenu(e) {
        if (press.current || suppress.current === e.currentTarget) e.preventDefault();
      },
      onClickCapture(e) {
        const held = suppress.current === e.currentTarget;
        suppress.current = null;
        if (held && e.detail !== 0) {
          e.preventDefault();
          e.stopPropagation();
        } else dismiss();
      },
    };
  }

  return { active, bind, card, onCardEnter: cancel, onCardLeave: leaveHover };
}

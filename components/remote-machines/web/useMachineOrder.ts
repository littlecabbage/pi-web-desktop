import { useEffect, useRef, useState, type PointerEvent } from "react";
import { autoScrollDelta } from "@pi-web-desktop/component-sdk/drag";
import { moveMachine, type Machine } from "./machines";

// Use the release position too, even if the last move and release land
// between two animation frames. The local row is never a drop target.
function dropIndex(list: HTMLDivElement, y: number) {
  let index = 0;
  for (const [i, row] of list.querySelectorAll("[data-order-row]").entries()) {
    if (y < row.getBoundingClientRect().top) break;
    index = i;
  }
  return index;
}

export function useMachineOrder(order: Machine[], onChange: (next: Machine[]) => void) {
  const list = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ pointerId: number; from: number; to: number } | null>(null);
  const pointerY = useRef(0);
  const [moved, setMoved] = useState<string | null>(null);
  const preview = drag ? moveMachine(order, drag.from, drag.to) : order;
  const dragging = drag !== null;

  // The list holds capture so the grip can move between rows without losing
  // touch input. Scroll while the pointer rests at either edge of a long list.
  useEffect(() => {
    const container = list.current;
    if (!container || !dragging) return;
    let frame: number;
    function track() {
      if (!container) return;
      const { top, bottom } = container.getBoundingClientRect();
      container.scrollTop += autoScrollDelta(pointerY.current, top, bottom, 36, 12);
      const to = dropIndex(container, pointerY.current);
      setDrag((current) => current && current.to !== to ? { ...current, to } : current);
      frame = requestAnimationFrame(track);
    }
    frame = requestAnimationFrame(track);
    return () => cancelAnimationFrame(frame);
  }, [dragging]);

  function start(event: PointerEvent, from: number) {
    if (drag || event.button !== 0 || !event.isPrimary || !list.current) return;
    event.preventDefault();
    pointerY.current = event.clientY;
    list.current.setPointerCapture(event.pointerId);
    setDrag({ pointerId: event.pointerId, from, to: from });
  }

  function move(from: number, to: number) {
    const next = moveMachine(order, from, to);
    if (next === order) return;
    setMoved(order[from].address);
    onChange(next);
  }

  function cancel(event: PointerEvent) {
    if (drag?.pointerId === event.pointerId) setDrag(null);
  }

  const listProps = {
    ref: list,
    onPointerMove(event: PointerEvent) {
      if (drag?.pointerId === event.pointerId) pointerY.current = event.clientY;
    },
    onPointerUp(event: PointerEvent<HTMLDivElement>) {
      if (drag?.pointerId !== event.pointerId) return;
      move(drag.from, dropIndex(event.currentTarget, event.clientY));
      setDrag(null);
    },
    onLostPointerCapture: cancel,
    onPointerCancel: cancel,
  };

  return { listProps, preview, start, move, dragging, highlighted: drag ? order[drag.from].address : moved };
}

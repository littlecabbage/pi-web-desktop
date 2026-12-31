"use client";

import { useLayoutEffect, useRef } from "react";

/** Focuses the shared search field once both the sidebar and its Sessions panel are drawn. */
export function useSessionSearchFocus(drawn: boolean) {
  const input = useRef<HTMLInputElement>(null);
  const waiting = useRef(false);

  useLayoutEffect(() => {
    if (drawn && waiting.current && input.current) {
      waiting.current = false;
      input.current.focus();
    }
  }, [drawn]);

  function requestFocus() {
    if (drawn && input.current) input.current.focus();
    else waiting.current = true;
  }

  return { input, requestFocus };
}

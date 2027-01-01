import { useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useBackToClose } from "@pi-web-desktop/component-sdk/useBackToClose";
import styles from "./machines.module.css";

export function Dialog({ label, className, onCancel, children }: {
  label: string;
  className: string;
  onCancel: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useBackToClose(true, onCancel);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  // The top layer keeps the workspace inert. Keys in a dialog (especially
  // Escape) must not reach the global stop-agent or new-session shortcuts.
  return createPortal(
    <dialog ref={ref} aria-label={label} aria-modal="true" className={`${styles.dialog} ${className}`}
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => { event.preventDefault(); event.stopPropagation(); onCancel(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      {children}
    </dialog>,
    document.body,
  );
}

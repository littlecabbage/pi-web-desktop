import { useEffect, useRef } from "react";
import type { WorkspaceCatalog } from "@pi-web-desktop/component-sdk/web";

export function useWorkspaceCatalog(
  publish: ((catalog: WorkspaceCatalog) => void) | undefined,
  { families, uiState, runningIds, detailsReady, failed }: WorkspaceCatalog,
  loadSessions: () => Promise<boolean>,
) {
  const open = Boolean(publish);
  useEffect(() => {
    publish?.({ families, uiState, runningIds, detailsReady, failed });
  }, [detailsReady, failed, families, publish, runningIds, uiState]);

  const wasOpen = useRef(open);
  useEffect(() => {
    const entered = open && !wasOpen.current;
    wasOpen.current = open;
    if (!open || !detailsReady) return;
    const refresh = () => {
      if (document.visibilityState === "visible") void loadSessions();
    };
    if (entered) refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [detailsReady, loadSessions, open]);
}

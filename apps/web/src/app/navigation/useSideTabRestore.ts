import { useState, useEffect, useLayoutEffect } from "react";
import { restoreSideTabs, sideTabsKey } from "@web/workspace/tabs/side-tab-state";
import { linkedSessionId, withTabOpen } from "@web/app/navigation/initial-navigation";
import { getTabOpen } from "@web/storage/tab-session";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useFileTabs } from "@web/workspace/tabs/useFileTabs";
import type { useTerminalTabs } from "@web/workspace/tabs/useTerminalTabs";
import type { useSideChatTabs } from "@web/workspace/tabs/useSideChatTabs";
import type { useFileWorkspace } from "./useFileWorkspace";

export function useSideTabRestore({ initialization, selection, layout, fileState, terminalState, sideState, fileWorkspace }: {
  initialization: ReturnType<typeof useAppInitialization>;
  selection: ReturnType<typeof useSessionSelection>;
  layout: ReturnType<typeof usePanelLayout>;
  fileState: ReturnType<typeof useFileTabs>;
  terminalState: ReturnType<typeof useTerminalTabs>;
  sideState: ReturnType<typeof useSideChatTabs>;
  fileWorkspace: ReturnType<typeof useFileWorkspace>;
}) {
  const { initialNavigation, setInitialNavigation, isMobile } = initialization;
  const { selectedSession, sessionCatalog, catalogLoaded, activeSessionFamily } = selection;
  const { rightPanelOpen, setRightPanelOpen } = layout;
  const { fileTabs, activeFileTabId, setActiveFileTabId } = fileState;
  const { terminalTabs } = terminalState;
  const { setAgentTabs, sideTabOwnerRef, sideTabsReadyRef, sideTabsSavedOnWorkspaceSwitchRef } = sideState;
  const { rememberSideTabs } = fileWorkspace;

  const initialSessionId = initialNavigation.sessionId;
  const initialLinkedSessionId = linkedSessionId(initialNavigation);
  // True once the initial ?session= URL param has been resolved (or confirmed absent)
  const [initialSessionRestored, setInitialSessionRestored] = useState<boolean>(() => !initialSessionId);
  const sideTabOwner = activeSessionFamily?.root.id ?? null;
  useEffect(() => {
    if (!catalogLoaded || !initialSessionRestored) return;
    const previous = sideTabOwnerRef.current;
    if (!sideTabsReadyRef.current || previous !== sideTabOwner) {
      if (sideTabsReadyRef.current && previous && !sideTabsSavedOnWorkspaceSwitchRef.current) rememberSideTabs(previous);
      sideTabsSavedOnWorkspaceSwitchRef.current = false;
      sideTabsReadyRef.current = true;
      sideTabOwnerRef.current = sideTabOwner;
      let restored = { tabs: [] as { sessionId: string; label: string; side: true }[], activeId: null as string | null, open: false };
      if (sideTabOwner) {
        try { restored = restoreSideTabs(window.sessionStorage.getItem(sideTabsKey(sideTabOwner)), sideTabOwner, sessionCatalog); }
        catch { /* storage is optional */ }
      }
      setAgentTabs((tabs) => [...tabs.filter((tab) => !tab.side), ...restored.tabs]);
      const nextId = restored.activeId === `agent:${selectedSession?.id}` ? null : restored.activeId;
      if (nextId || activeFileTabId?.startsWith("agent:") || !activeFileTabId) {
        // With no session before (the page's load, a new chat) an empty panel lost no tab.
        const staysOpen = !previous && !activeFileTabId && rightPanelOpen;
        const fallback = isMobile ? fileTabs.at(-1)?.id ?? terminalTabs.at(-1)?.id : null;
        setActiveFileTabId(nextId ?? fallback ?? null);
        setRightPanelOpen(staysOpen || (nextId ? restored.open : Boolean(fallback) && rightPanelOpen));
      }
      return;
    }
    if (sideTabOwner) rememberSideTabs(sideTabOwner);
    sideTabsSavedOnWorkspaceSwitchRef.current = false;
  }, [activeFileTabId, catalogLoaded, fileTabs, initialSessionRestored, rememberSideTabs, rightPanelOpen, selectedSession?.id, sessionCatalog, sideTabOwner, terminalTabs, isMobile, setActiveFileTabId, setAgentTabs, setRightPanelOpen, sideTabOwnerRef, sideTabsReadyRef, sideTabsSavedOnWorkspaceSwitchRef]);
  // Start the core without waiting for optional views. A view claiming the root
  // after discovery cancels any still pending restoration below.
  useLayoutEffect(() => {
    const next = withTabOpen(initialNavigation, getTabOpen());
    if (next === initialNavigation) return;
    setInitialNavigation(next);
    if (next.sessionId) setInitialSessionRestored(false);
  }, [initialNavigation, setInitialNavigation]);

  return { setInitialSessionRestored, initialLinkedSessionId, initialSessionRestored, initialSessionId };
}

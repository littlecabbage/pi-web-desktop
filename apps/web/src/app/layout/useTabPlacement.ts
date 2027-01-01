import { useRef, useEffect, useLayoutEffect } from "react";
import { restoreTerminalTabs, TERMINAL_TABS_KEY } from "@web/workspace/tabs/terminal-tab-state";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { usePanelLayout } from "./usePanelLayout";
import type { useFileTabs } from "@web/workspace/tabs/useFileTabs";
import type { useTerminalTabs } from "@web/workspace/tabs/useTerminalTabs";
import type { usePanelTabs } from "../panels/usePanelTabs";

export function useTabPlacement({ initialization, layout, fileState, terminalState, panelTabsState }: {
  initialization: ReturnType<typeof useAppInitialization>;
  layout: ReturnType<typeof usePanelLayout>;
  fileState: ReturnType<typeof useFileTabs>;
  terminalState: ReturnType<typeof useTerminalTabs>;
  panelTabsState: ReturnType<typeof usePanelTabs>;
}) {
  const { isMobile } = initialization;
  const { rightPanelOpen, setRightPanelOpen, setWorkspaceFileId, dockId, setDockId } = layout;
  const { activeFileTabId, setActiveFileTabId } = fileState;
  const { terminalTabs, setTerminalTabs, terminalsRestored, setTerminalsRestored } = terminalState;
  const { panelTabs } = panelTabsState;

  // Restore PTYs once, before first paint. Resizing past the phone breakpoint
  // must never replay saved tabs over an already running terminal.
  const mobileAtStartup = useRef(isMobile);
  useLayoutEffect(() => {
    try {
      const saved = restoreTerminalTabs(window.sessionStorage.getItem(TERMINAL_TABS_KEY));
      setTerminalTabs(saved.tabs);
      if (saved.activeId) {
        if (mobileAtStartup.current) {
          setActiveFileTabId(saved.activeId);
          setRightPanelOpen(saved.open);
        } else if (saved.open) {
          setDockId(saved.activeId);
        }
      }
    } catch { /* storage is optional */ }
    setTerminalsRestored(true);
  }, [setActiveFileTabId, setDockId, setRightPanelOpen, setTerminalTabs, setTerminalsRestored]);

  useEffect(() => {
    if (!terminalsRestored) return;
    try {
      window.sessionStorage.setItem(TERMINAL_TABS_KEY, JSON.stringify({
        tabs: terminalTabs.map(({ id, cwd, n }) => ({ id, cwd, n })),
        activeId: isMobile ? activeFileTabId : dockId,
        open: isMobile ? rightPanelOpen : dockId !== null,
      }));
    } catch { /* storage is optional */ }
  }, [terminalTabs, activeFileTabId, rightPanelOpen, terminalsRestored, isMobile, dockId]);

  // Move a phone's active tab back to its desktop location when widening.
  const wasMobile = useRef(isMobile);
  useLayoutEffect(() => {
    const widening = wasMobile.current && !isMobile;
    wasMobile.current = isMobile;
    if (!widening || panelTabs.some((tab) => tab.id === activeFileTabId)) return;
    if (rightPanelOpen && activeFileTabId) {
      if (activeFileTabId.startsWith("file:")) setWorkspaceFileId(activeFileTabId);
      else if (terminalTabs.some((tab) => tab.id === activeFileTabId)) setDockId(activeFileTabId);
    }
    setActiveFileTabId(null);
    setRightPanelOpen(false);
  }, [activeFileTabId, isMobile, panelTabs, rightPanelOpen, terminalTabs, setActiveFileTabId, setDockId, setRightPanelOpen, setWorkspaceFileId]);
}

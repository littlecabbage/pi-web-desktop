import { useCallback } from "react";
import { newTerminalTab, nextTerminalNumber } from "@web/workspace/tabs/terminal-tab-state";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useFileTabs } from "@web/workspace/tabs/useFileTabs";
import type { useTerminalTabs } from "@web/workspace/tabs/useTerminalTabs";

export function useTerminalActions({ initialization, layout, fileState, terminalState }: {
  initialization: ReturnType<typeof useAppInitialization>;
  layout: ReturnType<typeof usePanelLayout>;
  fileState: ReturnType<typeof useFileTabs>;
  terminalState: ReturnType<typeof useTerminalTabs>;
}) {
  const { isMobile } = initialization;
  const { setSidebarOpen, setRightPanelOpen, dockRight, setDockId } = layout;
  const { setActiveFileTabId } = fileState;
  const { terminalTabs, setTerminalTabs } = terminalState;

  const handleOpenTerminal = useCallback((cwd: string) => {
    const existing = terminalTabs.find((tab) => tab.cwd === cwd);
    const tab = existing ?? newTerminalTab(cwd);
    if (!existing) setTerminalTabs((tabs) => [...tabs, tab]);
    if (isMobile) {
      setActiveFileTabId(tab.id);
      setRightPanelOpen(true);
      setSidebarOpen(false);
    } else {
      if (dockRight) setRightPanelOpen(false);
      setDockId(tab.id);
    }
  }, [terminalTabs, isMobile, dockRight, setActiveFileTabId, setDockId, setRightPanelOpen, setSidebarOpen, setTerminalTabs]);

  // A terminal's + button: another shell in the same folder, in a tab of its own.
  const handleNewTerminal = useCallback((cwd: string) => {
    const tab = newTerminalTab(cwd);
    // Numbered from the tabs as the update finds them, so two quick clicks get different numbers.
    setTerminalTabs((tabs) => [...tabs, { ...tab, n: nextTerminalNumber(tabs, cwd) }]);
    if (isMobile) setActiveFileTabId(tab.id);
    else setDockId(tab.id);
  }, [isMobile, setActiveFileTabId, setDockId, setTerminalTabs]);

  return { handleOpenTerminal, handleNewTerminal };
}

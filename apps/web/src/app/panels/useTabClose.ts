import { useCallback, useRef, useEffect } from "react";
import { LONG_LIVED_UI_TAB_PREFIX } from "@web/chat/extensions/long-lived-ui-feed";
import { panelTabAfterClosing } from "@web/workspace/tabs/panel-tab-order";
import { endFileDraft, hasUnsavedFileDraft } from "@web/workspace/files/drafts/file-drafts";
import { newTerminalTab, type TerminalTab } from "@web/workspace/tabs/terminal-tab-state";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useTopPanels } from "./useTopPanels";
import type { useFileTabs } from "@web/workspace/tabs/useFileTabs";
import type { useTerminalTabs } from "@web/workspace/tabs/useTerminalTabs";
import type { useSideChatTabs } from "@web/workspace/tabs/useSideChatTabs";
import type { usePanelTabs } from "./usePanelTabs";
import type { useSideChatActions } from "./useSideChatActions";

export function useTabClose({
  initialization, layout, panels, fileState, terminalState, sideState, panelTabsState, sideActions,
}: {
  initialization: ReturnType<typeof useAppInitialization>;
  layout: ReturnType<typeof usePanelLayout>;
  panels: ReturnType<typeof useTopPanels>;
  fileState: ReturnType<typeof useFileTabs>;
  terminalState: ReturnType<typeof useTerminalTabs>;
  sideState: ReturnType<typeof useSideChatTabs>;
  panelTabsState: ReturnType<typeof usePanelTabs>;
  sideActions: ReturnType<typeof useSideChatActions>;
}) {
  const { translate, isMobile } = initialization;
  const { setSidebarOpen, setRightPanelOpen, setWorkspaceFileId, setDockId, setMobileToolbarMoreOpen } = layout;
  const { setActiveTopPanel } = panels;
  const { fileTabs, setFileTabs, setActiveFileTabId } = fileState;
  const { terminalTabs, setTerminalTabs } = terminalState;
  const { setAgentTabs } = sideState;
  const { longLivedUiFeed, longLivedTabs, workspaceTabs, dockTabs, panelStripIds } = panelTabsState;
  const { handleOpenSubagentTab, openSubagentTabIds } = sideActions;

  const handleToggleSubagentTab = (sessionId: string, label: string, side?: boolean) => {
    if (openSubagentTabIds.has(sessionId)) {
      handleCloseFileTab(`agent:${sessionId}`);
      return;
    }
    if (isMobile) setActiveTopPanel(null);
    handleOpenSubagentTab(sessionId, label, side);
  };

  const handleTerminalClosed = (tab: TerminalTab) => {
    const replacement = tab.closing === "restart" ? newTerminalTab(tab.cwd, tab.n) : null;
    const next = panelTabAfterClosing(panelStripIds, [tab.id], replacement?.id);
    setTerminalTabs((tabs) => tabs.flatMap((item) => item.id !== tab.id ? [item] : replacement ? [replacement] : []));
    const nextDock = panelTabAfterClosing(dockTabs.map((item) => item.id), [tab.id], replacement?.id);
    setDockId((current) => current === tab.id ? nextDock : current);
    if (isMobile) {
      setActiveFileTabId((current) => current !== tab.id ? current : next);
      if (!next) setRightPanelOpen(false);
    }
  };

  // A long-lived UI opening shows its tab at once, as pi's TUI shows the component (a phone
  // swaps the chat for the panel, as opening a file does). One the page saw before, replayed
  // when the chat comes back to its session, only returns as a tab. A closed one's tab goes,
  // and the panel closes with its last tab.
  const seenLongLivedTabsRef = useRef(new Set<string>());
  const longLivedTabIds = longLivedTabs.map((tab) => tab.id).join("\n");
  const previousLongLivedTabIdsRef = useRef<readonly string[]>([]);
  useEffect(() => {
    const ids = longLivedTabIds ? longLivedTabIds.split("\n") : [];
    const previous = previousLongLivedTabIdsRef.current;
    previousLongLivedTabIdsRef.current = ids;
    const opened = ids.filter((id) => !seenLongLivedTabsRef.current.has(id));
    for (const id of opened) seenLongLivedTabsRef.current.add(id);
    const newest = opened.at(-1);
    if (newest) {
      setActiveFileTabId(newest);
      setRightPanelOpen(true);
      if (isMobile) {
        setSidebarOpen(false);
        setActiveTopPanel(null);
        setMobileToolbarMoreOpen(false);
      }
      return;
    }
    const closed = previous.filter((id) => !ids.includes(id));
    if (closed.length === 0) return;
    // The strip no longer has the closed UIs' tabs.
    const next = panelTabAfterClosing(panelStripIds, closed);
    setActiveFileTabId((current) => current && closed.includes(current) ? next : current);
    if (!next) setRightPanelOpen(false);
  }, [longLivedTabIds, isMobile, panelStripIds, setActiveFileTabId, setActiveTopPanel, setMobileToolbarMoreOpen, setRightPanelOpen, setSidebarOpen]);

  const handleCloseFileTab = useCallback((tabId: string) => {
    // A long-lived UI closes itself: its card is cancelled, or its TUI gets Esc, and its tab
    // goes once the UI is gone.
    if (tabId.startsWith(LONG_LIVED_UI_TAB_PREFIX)) {
      longLivedUiFeed?.close(tabId.slice(LONG_LIVED_UI_TAB_PREFIX.length));
      return;
    }
    if (terminalTabs.some((tab) => tab.id === tabId)) {
      setTerminalTabs((tabs) => tabs.map((tab) => tab.id === tabId && !tab.closing ? { ...tab, closing: "close" } : tab));
      return;
    }
    // A file with unsaved edits asks first; closing its tab ends the edit.
    const fileTab = tabId.startsWith("file:") ? fileTabs.find((tab) => tab.id === tabId) : undefined;
    if (fileTab?.filePath) {
      if (
        hasUnsavedFileDraft(fileTab.filePath)
        && !window.confirm(translate("files.discardEdit", { file: fileTab.label }))
      ) return;
      endFileDraft(fileTab.filePath);
    }
    const next = panelTabAfterClosing(panelStripIds, [tabId]);
    if (tabId.startsWith("agent:")) {
      setAgentTabs((tabs) => tabs.filter((tab) => `agent:${tab.sessionId}` !== tabId));
    } else {
      setFileTabs((tabs) => tabs.filter((tab) => tab.id !== tabId));
      const nextFile = panelTabAfterClosing(workspaceTabs.map((tab) => tab.id), [tabId]);
      setWorkspaceFileId((cur) => cur === tabId ? nextFile : cur);
      if (!isMobile) return;
    }
    setActiveFileTabId((cur) => (cur === tabId ? next : cur));
    if (!next) setRightPanelOpen(false);
  }, [terminalTabs, longLivedUiFeed, panelStripIds, fileTabs, translate, workspaceTabs, isMobile, setActiveFileTabId, setAgentTabs, setFileTabs, setRightPanelOpen, setTerminalTabs, setWorkspaceFileId]);

  return { handleCloseFileTab, handleTerminalClosed, handleToggleSubagentTab };
}

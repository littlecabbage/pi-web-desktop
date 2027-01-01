import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import type { Tab } from "@web/workspace/tabs/TabBar";
import type { LongLivedUiFeed, LongLivedUiTab as LongLivedUiTabInfo } from "@web/chat/extensions/long-lived-ui-feed";
import { movePanelTab, orderPanelTabs } from "@web/workspace/tabs/panel-tab-order";
import { terminalTabLabel } from "@web/workspace/tabs/terminal-tab-state";
import { getFileName } from "@pi-web-desktop/contracts/file-paths";
import { sideChatTitle } from "@pi-web-desktop/contracts/session-family";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useFileTabs } from "@web/workspace/tabs/useFileTabs";
import type { useTerminalTabs } from "@web/workspace/tabs/useTerminalTabs";
import type { useSideChatTabs } from "@web/workspace/tabs/useSideChatTabs";
import type { useWorkspaceTabs } from "@web/workspace/tabs/useWorkspaceTabs";

/** Panel tab id of the last sub-agent tab, or null when there is none. */
const NO_LONG_LIVED_UI_TABS: readonly LongLivedUiTabInfo[] = [];
const noLongLivedUiTabs = () => NO_LONG_LIVED_UI_TABS;
const subscribeNowhere = () => () => {};

export function usePanelTabs({ initialization, selection, fileState, terminalState, sideState, workspaceState }: {
  initialization: ReturnType<typeof useAppInitialization>;
  selection: ReturnType<typeof useSessionSelection>;
  fileState: ReturnType<typeof useFileTabs>;
  terminalState: ReturnType<typeof useTerminalTabs>;
  sideState: ReturnType<typeof useSideChatTabs>;
  workspaceState: ReturnType<typeof useWorkspaceTabs>;
}) {
  const { translate, isMobile } = initialization;
  const { sessionCatalog, activeSessionFamily } = selection;
  const { fileTabs } = fileState;
  const { terminalTabs } = terminalState;
  const { agentTabs } = sideState;
  const { panelTabOrder, setPanelTabOrder } = workspaceState;

  // The main chat's long-lived extension UIs, one tab each while they are open (LongLivedUiTab).
  const [longLivedUiFeed, setLongLivedUiFeed] = useState<LongLivedUiFeed | null>(null);
  const longLivedTabs = useSyncExternalStore(
    longLivedUiFeed?.subscribe ?? subscribeNowhere,
    longLivedUiFeed?.getTabs ?? noLongLivedUiTabs,
    noLongLivedUiTabs,
  );
  const allTabs: Tab[] = orderPanelTabs([
    ...fileTabs,
    ...terminalTabs.map((tab) => ({
      id: tab.id,
      label: terminalTabLabel(tab, getFileName(tab.cwd) || tab.cwd),
      filePath: tab.cwd,
      kind: "terminal" as const,
      closing: Boolean(tab.closing),
    })),
    ...agentTabs.map((tab) => {
      const session = tab.side ? sessionCatalog.find((item) => item.id === tab.sessionId) : undefined;
      const label = session ? sideChatTitle(session, translate("agentSwitcher.sideChat"), activeSessionFamily?.subagents ?? []) : tab.label;
      return {
        id: `agent:${tab.sessionId}`,
        label,
        filePath: label,
        kind: (tab.side ? "side" : "agent") as "agent" | "side",
      };
    }),
    ...longLivedTabs.map((tab) => ({
      id: tab.id,
      label: tab.label || translate("chat.extensionPanel"),
      filePath: tab.label || translate("chat.extensionPanel"),
      kind: "extension" as const,
    })),
  ], panelTabOrder);
  const panelTabs = isMobile ? allTabs : allTabs.filter((tab) => tab.kind && tab.kind !== "terminal");
  const workspaceTabs = useMemo(() => orderPanelTabs(fileTabs, panelTabOrder), [fileTabs, panelTabOrder]);
  const dockTabs = allTabs.filter((tab) => tab.kind === "terminal");
  const reorderTab = (source: string, target: string, after: boolean) =>
    setPanelTabOrder(movePanelTab(allTabs.map((tab) => tab.id), source, target, after));
  // A closed tab leaves the saved order, so reopening it appends it like any new tab.
  // A key that changes only with the ids, in JSON: a file tab's id holds its path, and a
  // path may hold any character a separator could be.
  const panelTabIdsKey = JSON.stringify(allTabs.map((tab) => tab.id));
  // The strip's tabs in the order it shows them: a closed shown tab gives way to the last one left.
  const stripKey = JSON.stringify(panelTabs.map((tab) => tab.id));
  const panelStripIds = useMemo(() => JSON.parse(stripKey) as string[], [stripKey]);
  useEffect(() => {
    const open = new Set<string>(JSON.parse(panelTabIdsKey));
    setPanelTabOrder((order) => order.every((id) => open.has(id)) ? order : order.filter((id) => open.has(id)));
  }, [panelTabIdsKey, setPanelTabOrder]);

  return {
    panelTabs, panelStripIds, longLivedUiFeed, longLivedTabs, workspaceTabs, dockTabs, setLongLivedUiFeed,
    reorderTab,
  };
}

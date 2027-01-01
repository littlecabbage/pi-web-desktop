import styles from "../shell.module.css";
import { TabBar } from "@web/workspace/tabs/TabBar";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { usePanelLayout } from "./usePanelLayout";
import type { useTerminalTabs } from "@web/workspace/tabs/useTerminalTabs";
import type { usePanelTabs } from "../panels/usePanelTabs";
import type { useTabClose } from "../panels/useTabClose";
import type { createWorkspaceLayout } from "./createWorkspaceLayout";

export function TerminalDock({ initialization, layout, terminalState, panelTabsState, tabs, workspaceLayout }: {
  initialization: ReturnType<typeof useAppInitialization>;
  layout: ReturnType<typeof usePanelLayout>;
  terminalState: ReturnType<typeof useTerminalTabs>;
  panelTabsState: ReturnType<typeof usePanelTabs>;
  tabs: ReturnType<typeof useTabClose>;
  workspaceLayout: ReturnType<typeof createWorkspaceLayout>;
}) {
  const { hasGraph, translate, isMobile } = initialization;
  const { setRightPanelOpen, dockRight, setDockRight, dockId, setDockId } = layout;
  const { terminalTabs } = terminalState;
  const { dockTabs, reorderTab } = panelTabsState;
  const { handleCloseFileTab } = tabs;
  const { terminalVisible, terminals, showFiles } = workspaceLayout;
  return (
    <>
      {!isMobile && terminalTabs.length > 0 && (
        <section className={styles.dock} hidden={!terminalVisible} aria-label={translate("terminal.title")} data-terminal-dock={dockRight ? "right" : "bottom"}>
          <div className={styles.dockBar}>
            {dockRight && <>
              <button type="button" onClick={() => showFiles("files")}>{translate("sidebar.tabFiles")}</button>
              <button type="button" onClick={() => showFiles("changes")}>{translate("files.tabChanges")}</button>
              {hasGraph && <button type="button" onClick={() => showFiles("graph")}>{translate("files.tabGraph")}</button>}
            </>}
            <div className={styles.tabs}>
              <TabBar tabs={dockTabs} activeTabId={dockId ?? ""} onSelectTab={setDockId}
                onCloseTab={handleCloseFileTab} onReorderTab={reorderTab} />
            </div>
            <button type="button" title={translate(dockRight ? "terminal.dockBottom" : "terminal.dockRight")}
              aria-label={translate(dockRight ? "terminal.dockBottom" : "terminal.dockRight")}
              onClick={() => { setRightPanelOpen(false); setDockRight(!dockRight); }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <path d={dockRight ? "M3 15h18" : "M15 3v18"} />
              </svg>
            </button>
            <button type="button" aria-label={translate("terminal.hide")} title={translate("terminal.hide")} onClick={() => setDockId(null)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M5 12h14" />
              </svg>
            </button>
          </div>
          <div className={styles.terminalBody}>{terminals}</div>
        </section>
      )}
    </>
  );
}

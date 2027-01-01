import { useState, useCallback, useEffect } from "react";
import type { ModelsSettingsTarget, SettingsSection } from "@pi-web-desktop/component-sdk/settings-navigation";
import { focusIfLost } from "@web/platform/stacked-dialog";
import { closesOnOutsidePress, createTopPanelEscapeListener, isPressOutside, type TopPanel } from "@web/workspace/layout/top-panel-dismiss";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useSettingsState } from "./useSettingsState";
import type { usePanelLayout } from "../layout/usePanelLayout";
import type { useToolbarFeed } from "../toolbar/useToolbarFeed";

export function useTopPanels({ initialization, selection, settings, layout, toolbar }: {
  initialization: ReturnType<typeof useAppInitialization>;
  selection: ReturnType<typeof useSessionSelection>;
  settings: ReturnType<typeof useSettingsState>;
  layout: ReturnType<typeof usePanelLayout>;
  toolbar: ReturnType<typeof useToolbarFeed>;
}) {
  const { isMobile, isNarrowMobile } = initialization;
  const { activeSessionFamily } = selection;
  const { setSettingsSection, setSettingsModelsTarget, setSettingsOpenAtHome } = settings;
  const {
    sidebarOpen, setSidebarOpen, rightPanelOpen, rightPanelFullWidth, mobileToolbarMoreOpen,
    setMobileToolbarMoreOpen, setMobileMinimapOpen,
  } = layout;
  const { topBarRef, bottomBarRef, toolbarFeedRef, sessionHasBranches } = toolbar;

  // Single active panel — only one dropdown open at a time
  const [activeTopPanel, setActiveTopPanel] = useState<TopPanel | null>(null);
  const [topPanelPos, setTopPanelPos] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number } | null>(null);

  useEffect(() => {
    if (!sessionHasBranches) {
      setActiveTopPanel((panel) => panel === "branches" ? null : panel);
    }
  }, [sessionHasBranches]);

  useEffect(() => {
    if (!activeSessionFamily) {
      setActiveTopPanel((panel) => panel === "agents" ? null : panel);
    }
  }, [activeSessionFamily]);

  useEffect(() => {
    if (rightPanelFullWidth) setActiveTopPanel(null);
  }, [rightPanelFullWidth]);

  // The full-screen minimap and the other phone panels never stack.
  useEffect(() => {
    if (sidebarOpen || rightPanelOpen || activeTopPanel || mobileToolbarMoreOpen) {
      setMobileMinimapOpen(false);
    }
  }, [sidebarOpen, rightPanelOpen, activeTopPanel, mobileToolbarMoreOpen, setMobileMinimapOpen]);

  const toggleTopPanel = useCallback((
    panel: TopPanel,
    keepMobileToolbarOpen = false,
  ) => {
    if (isMobile) setSidebarOpen(false);
    setActiveTopPanel((cur) => cur === panel ? null : panel);
    if (isMobile && isNarrowMobile && keepMobileToolbarOpen) setMobileToolbarMoreOpen(true);
  }, [isMobile, isNarrowMobile, setMobileToolbarMoreOpen, setSidebarOpen]);

  // The open panel closes on a press outside the top bar (Debug excepted) and on an Escape nothing
  // nearer took, never another panel that took its place. The Escape listener is on `document`, so it
  // runs after whatever is nearer and before the window's Stop shortcut, which a handled Escape skips.
  // Focus inside the panel leaves the page with it: once the panel is gone (the next frame), its
  // button gets it back, unless the user moved it meanwhile (focusIfLost).
  useEffect(() => {
    if (!activeTopPanel) return;
    const close = () => setActiveTopPanel((panel) => panel === activeTopPanel ? null : panel);
    const handleKeyDown = createTopPanelEscapeListener(document, () => topBarRef.current, (restoreFocus) => {
      close();
      if (!restoreFocus) return;
      requestAnimationFrame(() => focusIfLost(
        document,
        bottomBarRef.current?.querySelector<HTMLElement>(`[data-top-panel-button="${activeTopPanel}"]`)
          ?? document.querySelector<HTMLElement>(`[data-top-panel-button="${activeTopPanel}"]`)
          ?? topBarRef.current?.querySelector<HTMLElement>(`[data-top-panel-button="${activeTopPanel}"]`)
          ?? null,
      ));
    });
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[data-top-panel-button="session"]')) return;
      if (isPressOutside(event, topBarRef.current) && isPressOutside(event, bottomBarRef.current)) close();
    };
    const outsidePress = closesOnOutsidePress(activeTopPanel);
    document.addEventListener("keydown", handleKeyDown);
    if (outsidePress) document.addEventListener("pointerdown", handlePointerDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (outsidePress) document.removeEventListener("pointerdown", handlePointerDown, true);
    };
  }, [activeTopPanel, bottomBarRef, topBarRef]);

  const handleSystemInfoToggle = useCallback((
    panel: "system" | "tools",
    keepMobileToolbarOpen = false,
  ) => {
    const opening = activeTopPanel !== panel;
    toggleTopPanel(panel, keepMobileToolbarOpen);
    if (!opening) return;
    toolbarFeedRef.current?.loadSystemInfo();
  }, [activeTopPanel, toggleTopPanel, toolbarFeedRef]);

  const openSessionStatsPanel = useCallback(() => {
    if (isMobile) setSidebarOpen(false);
    setMobileToolbarMoreOpen(false);
    setActiveTopPanel("session");
  }, [isMobile, setMobileToolbarMoreOpen, setSidebarOpen]);

  // The composer opens Settings too: a bare /mcp opens Settings › MCP (useAgentSession), and the
  // empty new-session page a provider's pane in Settings › Models.
  const openSettingsSection = useCallback((section: SettingsSection, modelsTarget?: ModelsSettingsTarget) => {
    if (isMobile) setMobileMinimapOpen(false);
    setSettingsOpenAtHome(false);
    setSettingsModelsTarget(section === "models" ? modelsTarget ?? null : null);
    setSettingsSection(section);
  }, [isMobile, setMobileMinimapOpen, setSettingsModelsTarget, setSettingsOpenAtHome, setSettingsSection]);

  return {
    activeTopPanel, setActiveTopPanel, setTopPanelPos, toggleTopPanel, handleSystemInfoToggle, topPanelPos,
    openSessionStatsPanel, openSettingsSection,
  };
}

import { useCallback, useEffect } from "react";
import { useBackToClose } from "@pi-web-desktop/component-sdk/useBackToClose";
import { toggleSidebarOpen } from "@web/workspace/sidebar/sidebar-open";
import { AGENT_PANEL_WIDTH } from "./dimensions";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useNavigationState } from "../navigation/useNavigationState";
import type { useSettingsState } from "../panels/useSettingsState";
import type { usePanelLayout } from "./usePanelLayout";
import type { useToolbarFeed } from "../toolbar/useToolbarFeed";
import type { useTopPanels } from "../panels/useTopPanels";

export function useLayoutActions({ initialization, selection, navigation, settings, layout, toolbar, panels }: {
  initialization: ReturnType<typeof useAppInitialization>;
  selection: ReturnType<typeof useSessionSelection>;
  navigation: ReturnType<typeof useNavigationState>;
  settings: ReturnType<typeof useSettingsState>;
  layout: ReturnType<typeof usePanelLayout>;
  toolbar: ReturnType<typeof useToolbarFeed>;
  panels: ReturnType<typeof useTopPanels>;
}) {
  const { overlay, closeView, isMobile, isNarrowMobile } = initialization;
  const { selectedSession } = selection;
  const { newSessionDraftId } = navigation;
  const { settingsSection } = settings;
  const {
    sidebarOpen, setSidebarOpen, desktopSidebarOpenRef, rightPanelOpen, setRightPanelOpen, setFilesOpen,
    dockRight, setDockId, filesVisible, panelVisible, setRightPanelExpanded, mobileToolbarMoreOpen,
    setMobileToolbarMoreOpen, setMobileMinimapOpen,
  } = layout;
  const { topBarRef, bottomBarRef, agentStripRef, mobileToolbarRef } = toolbar;
  const { activeTopPanel, setActiveTopPanel, setTopPanelPos } = panels;

  const handleSidebarToggle = useCallback(() => {
    if (isMobile) {
      setActiveTopPanel(null);
      setMobileToolbarMoreOpen(false);
    }
    setSidebarOpen((open) => {
      const next = toggleSidebarOpen({ open, desktopOpen: desktopSidebarOpenRef.current }, isMobile);
      desktopSidebarOpenRef.current = next.desktopOpen;
      return next.open;
    });
  }, [isMobile, desktopSidebarOpenRef, setActiveTopPanel, setMobileToolbarMoreOpen, setSidebarOpen]);

  const handleMobileToolbarMoreToggle = useCallback(() => {
    setSidebarOpen(false);
    setActiveTopPanel(null);
    setMobileToolbarMoreOpen((open) => !open);
  }, [setActiveTopPanel, setMobileToolbarMoreOpen, setSidebarOpen]);

  // On a phone the drawer and the right panel cover the page. Settings, over
  // them, has its own Back.
  const closeSidebar = useCallback(() => setSidebarOpen(false), [setSidebarOpen]);
  const closeRightPanel = useCallback(() => {
    if (filesVisible) setFilesOpen(false);
    else setRightPanelOpen(false);
  }, [filesVisible, setFilesOpen, setRightPanelOpen]);
  const openDesktopFiles = useCallback(() => {
    closeView();
    if (dockRight) setDockId(null);
    setRightPanelOpen(false);
    setFilesOpen(true);
  }, [closeView, dockRight, setDockId, setFilesOpen, setRightPanelOpen]);
  useBackToClose(isMobile && sidebarOpen && !settingsSection, closeSidebar);
  useBackToClose(isMobile && rightPanelOpen && !settingsSection, closeRightPanel);

  const handleRightPanelToggle = useCallback(() => {
    if (isMobile) {
      setSidebarOpen(false);
      setActiveTopPanel(null);
      setMobileToolbarMoreOpen(false);
      setRightPanelOpen((open) => !open);
    } else if (panelVisible) {
      closeRightPanel();
    } else {
      openDesktopFiles();
    }
  }, [isMobile, panelVisible, closeRightPanel, openDesktopFiles, setActiveTopPanel, setMobileToolbarMoreOpen, setRightPanelOpen, setSidebarOpen]);

  const handleRightPanelExpandToggle = useCallback(() => {
    setActiveTopPanel(null);
    setRightPanelExpanded((expanded) => !expanded);
  }, [setActiveTopPanel, setRightPanelExpanded]);

  const closeMobileMinimap = useCallback(() => {
    setMobileMinimapOpen(false);
  }, [setMobileMinimapOpen]);

  const handleMinimapToggle = useCallback(() => {
    setMobileMinimapOpen((open) => !open);
    setMobileToolbarMoreOpen(false);
    setActiveTopPanel(null);
    if (isMobile) setSidebarOpen(false);
  }, [isMobile, setActiveTopPanel, setMobileMinimapOpen, setMobileToolbarMoreOpen, setSidebarOpen]);

  useEffect(() => {
    if (!mobileToolbarMoreOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const toolbar = mobileToolbarRef.current;
      if (toolbar && event.composedPath().includes(toolbar)) return;
      setMobileToolbarMoreOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setMobileToolbarMoreOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [mobileToolbarMoreOpen, mobileToolbarRef, setMobileToolbarMoreOpen]);

  useEffect(() => {
    setMobileToolbarMoreOpen(false);
    setMobileMinimapOpen(false);
  }, [isMobile, isNarrowMobile, selectedSession?.id, newSessionDraftId, setMobileMinimapOpen, setMobileToolbarMoreOpen]);

  useEffect(() => {
    if (!activeTopPanel || !topBarRef.current) return;
    const anchorEl = !isMobile && bottomBarRef.current ? bottomBarRef.current : topBarRef.current;
    const openUp = !isMobile && Boolean(bottomBarRef.current);
    const update = () => {
      const rect = anchorEl.getBoundingClientRect();
      if (openUp) {
        setTopPanelPos({
          bottom: window.innerHeight - rect.top,
          left: rect.left,
          width: activeTopPanel === "agents" ? Math.min(AGENT_PANEL_WIDTH, rect.width) : rect.width,
          maxHeight: Math.max(120, rect.top - 16),
        });
        return;
      }
      if (activeTopPanel === "agents") {
        setTopPanelPos({
          // The switcher takes the place of the strip, which keeps its room under it.
          top: agentStripRef.current?.getBoundingClientRect().top ?? rect.bottom,
          left: rect.left,
          width: Math.min(AGENT_PANEL_WIDTH, rect.width),
          maxHeight: Math.max(120, window.innerHeight - (agentStripRef.current?.getBoundingClientRect().top ?? rect.bottom)),
        });
        return;
      }
      setTopPanelPos({
        top: rect.bottom,
        left: rect.left,
        width: rect.width,
        maxHeight: Math.max(120, window.innerHeight - rect.bottom),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(anchorEl);
    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [activeTopPanel, isMobile, overlay.open, agentStripRef, bottomBarRef, setTopPanelPos, topBarRef]);

  return {
    handleSidebarToggle, closeRightPanel, openDesktopFiles, handleRightPanelToggle, handleMinimapToggle,
    handleMobileToolbarMoreToggle, closeSidebar, handleRightPanelExpandToggle, closeMobileMinimap,
  };
}

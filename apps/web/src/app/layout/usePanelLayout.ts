import { useState, useCallback, useRef, useEffect, useLayoutEffect } from "react";
import { useSidebarAddress } from "../navigation/browser-address";
import { useResizablePanel } from "@web/workspace/layout/useResizablePanel";
import { SIDEBAR_SETTLE_MS, sidebarOpenAtBreakpoint } from "@web/workspace/sidebar/sidebar-open";
import {
  SPLIT_PANEL_MIN_WIDTH,
  getRightPanelMaxWidth,
  getSidebarMaxWidth,
  RIGHT_PANEL_DEFAULT_WIDTH,
  RIGHT_PANEL_MAX_WIDTH,
  RIGHT_PANEL_MIN_WIDTH,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
} from "@web/workspace/layout/panel-layout";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";

export function usePanelLayout(initialization: ReturnType<typeof useAppInitialization>) {
  const { searchParams, initialNavigation, overlay, translate, isMobile } = initialization;

  // Right from the first render, which is the browser's own (the page waits for
  // its language, app/page.tsx), so the width is known: a phone's drawer starts
  // closed. An effect that closed it would come late: what a mount effect sets
  // has React's idle priority here, and the chat can show first.
  const [sidebarOpen, setSidebarOpen] = useState(() => sidebarOpenAtBreakpoint(isMobile, !initialNavigation.sidebarCollapsed));
  const [viewSidebarOpen, setViewSidebarOpen] = useState(false);
  const viewSearchRef = useRef<(() => void) | null>(null);
  const viewCollapsedSidebar = overlay.open && !isMobile && !viewSidebarOpen;
  const showSessions = sidebarOpen && !viewCollapsedSidebar;
  const sidebarPanelOpen = sidebarOpen && !viewCollapsedSidebar;
  const desktopSidebarOpenRef = useRef(!initialNavigation.sidebarCollapsed);
  // True once a closing sidebar has finished its slide: CSS stops rendering the
  // panel's contents from then on (`sidebar-settled`), which takes the tree, the
  // file explorer and the toolbar out of style, layout and paint. It is state, so
  // it must be cleared before the panel is drawn again — in the same commit, or
  // the reopening frame shows an empty panel.
  const [sidebarSettled, setSidebarSettled] = useState(false);
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  // Mobile keeps its full-screen tab strip. On desktop the explorer, document
  // and shell can all be visible independently of the auxiliary chat panel.
  const [filesHost, setFilesHost] = useState<HTMLDivElement | null>(null);
  const [filesOpen, setFilesOpen] = useState(() => typeof window !== "undefined" && window.innerWidth >= SPLIT_PANEL_MIN_WIDTH);
  const [workspaceFileId, setWorkspaceFileId] = useState<string | null>(null);
  const [sessionSplit, setSessionSplit] = useState(false);
  // The document stays mounted when focus moves to the other half of a split.
  const [splitFocus, setSplitFocus] = useState<"chat" | "file">("chat");
  useEffect(() => {
    try {
      setSessionSplit(localStorage.getItem("pi-web:session-split") === "true");
    } catch {
      // Browser storage is best-effort.
    }
  }, []);
  const [dockRight, setDockRight] = useState(false);
  const [dockId, setDockId] = useState<string | null>(null);
  const dockVisible = !isMobile && !overlay.open && dockId !== null;
  const rightDockVisible = dockVisible && dockRight && !rightPanelOpen;
  const filesVisible = !isMobile && !overlay.open && filesOpen && !rightPanelOpen && !rightDockVisible;
  const panelVisible = rightPanelOpen || filesVisible;
  const [rightPanelExpanded, setRightPanelExpanded] = useState(false);
  const rightPanelFullWidth = rightPanelOpen && rightPanelExpanded && !isMobile;
  useEffect(() => {
    if (!rightPanelOpen || isMobile) setRightPanelExpanded(false);
  }, [rightPanelOpen, isMobile]);
  const [mobileToolbarMoreOpen, setMobileToolbarMoreOpen] = useState(false);
  const [mobileMinimapOpen, setMobileMinimapOpen] = useState(false);
  const moreControlsLabel = mobileToolbarMoreOpen ? translate("chat.close") : translate("chat.moreControls");
  const defaultSidebarWidth = SIDEBAR_DEFAULT_WIDTH;
  const sidebarWidthRef = useRef(defaultSidebarWidth);
  // The sidebar reads its saved width before the explorer reads its own.
  // Only reserve the minimum here so a fresh tab never shrinks a saved layout.
  const rightPanelWidthRef = useRef(RIGHT_PANEL_MIN_WIDTH);

  const getResponsiveSidebarMaxWidth = useCallback(
    () => typeof window === "undefined"
      ? SIDEBAR_MAX_WIDTH
      : getSidebarMaxWidth({
        viewportWidth: window.innerWidth,
        rightPanelOpen: panelVisible,
        rightPanelWidth: rightPanelWidthRef.current,
      }),
    [panelVisible],
  );
  const getResponsiveRightPanelMaxWidth = useCallback(
    () => typeof window === "undefined"
      ? RIGHT_PANEL_MAX_WIDTH
      : getRightPanelMaxWidth({
        viewportWidth: window.innerWidth,
        sidebarOpen,
        sidebarWidth: sidebarWidthRef.current,
      }),
    [sidebarOpen],
  );
  const sidebarResizer = useResizablePanel({
    ariaLabel: translate("layout.resizeSidebar"),
    cssVariable: "--sidebar-width",
    defaultWidth: defaultSidebarWidth,
    getMaxWidth: getResponsiveSidebarMaxWidth,
    growthDirection: "right",
    maxWidth: SIDEBAR_MAX_WIDTH,
    minWidth: SIDEBAR_MIN_WIDTH,
    storageKey: "pi-sidebar-width",
    widthRef: sidebarWidthRef,
  });
  const rightPanelResizer = useResizablePanel({
    ariaLabel: translate("layout.resizeFilePanel"),
    cssVariable: "--right-panel-width",
    defaultWidth: RIGHT_PANEL_DEFAULT_WIDTH,
    getMaxWidth: getResponsiveRightPanelMaxWidth,
    growthDirection: "left",
    maxWidth: RIGHT_PANEL_MAX_WIDTH,
    minWidth: RIGHT_PANEL_MIN_WIDTH,
    storageKey: "pi-right-panel-width",
    widthRef: rightPanelWidthRef,
  });
  const reclampSidebarWidth = sidebarResizer.reclampWidth;
  const reclampRightPanelWidth = rightPanelResizer.reclampWidth;
  // Crossing the breakpoint: on mobile the sidebar is an overlay drawer, closed
  // so the chat is visible; a desktop gets its own choice back. Mobile drawer
  // actions must not change that remembered desktop preference.
  useEffect(() => {
    setSidebarOpen(sidebarOpenAtBreakpoint(isMobile, desktopSidebarOpenRef.current));
  }, [isMobile]);
  // A closing sidebar keeps drawing until its slide is over (200 ms on a desktop,
  // 250 ms on a phone), then CSS stops rendering its contents — the tree, the file
  // explorer and the toolbar leave style, layout and paint until it is opened
  // again, while their state and scroll positions stay. Cleared in a layout effect
  // so the reopening commit already paints the panel.
  useLayoutEffect(() => {
    if (sidebarOpen) setSidebarSettled(false);
  }, [sidebarOpen]);
  useEffect(() => {
    if (sidebarOpen) return;
    const timer = setTimeout(() => setSidebarSettled(true), SIDEBAR_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [sidebarOpen]);
  useSidebarAddress(searchParams, isMobile, sidebarOpen);
  useEffect(() => {
    if (!panelVisible) return;
    reclampSidebarWidth();
    reclampRightPanelWidth();
  }, [reclampRightPanelWidth, reclampSidebarWidth, panelVisible]);

  return {
    sidebarOpen, setSidebarOpen, rightPanelOpen, rightPanelFullWidth, mobileToolbarMoreOpen,
    setMobileToolbarMoreOpen, setMobileMinimapOpen, desktopSidebarOpenRef, setRightPanelOpen, setFilesOpen,
    dockRight, setDockId, filesVisible, panelVisible, setRightPanelExpanded, workspaceFileId,
    setWorkspaceFileId, dockId, setViewSidebarOpen, setSplitFocus, sessionSplit, showSessions, filesHost,
    mobileMinimapOpen, setSessionSplit, splitFocus, dockVisible, rightDockVisible, viewSearchRef,
    viewCollapsedSidebar, sidebarPanelOpen, sidebarSettled, setFilesHost, setDockRight, moreControlsLabel,
    sidebarResizer, rightPanelResizer,
  };
}

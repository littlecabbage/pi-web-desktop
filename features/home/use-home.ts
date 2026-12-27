"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import type { SessionSidebar } from "@/components/SessionSidebar";
import { getInitialNavigation } from "@/lib/initial-navigation";
import { listenForNotificationNavigation } from "./notification-navigation";
import { homeCatalog, type HomeCatalog, type HomeCatalogSource } from "./home-projects";

const STORAGE_KEY = "pi-web:home";
// Keep both entry and dismissal across AppShell remounts in the same document.
const openInDocument = new WeakMap<Window, boolean>();

function initialHomeOpen(): boolean {
  const { requestedCwd, sessionId } = getInitialNavigation(new URLSearchParams(window.location.search));
  if (!requestedCwd && !sessionId) return true;

  // Home leaves the workspace in the address. Only a reload may restore Home
  // over that address; a fresh navigation (including after login) uses its link.
  try {
    const [navigation] = window.performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    return navigation?.type === "reload" && window.sessionStorage.getItem(STORAGE_KEY) === window.location.pathname;
  } catch {
    return false;
  }
}

function rememberHome(open: boolean) {
  openInDocument.set(window, open);
  try {
    if (open) window.sessionStorage.setItem(STORAGE_KEY, window.location.pathname);
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch { /* Same-tab reload recovery is optional. */ }
}

export interface HomeSidebar {
  open: boolean;
  renderEntry: (fitHeader: () => void) => ReactNode;
  onCatalog: (catalog: HomeCatalog | null) => void;
}

/** Home is a view of the loaded workspace. Its URL still names that workspace. */
export function useHome() {
  const [open, setOpen] = useState(false);
  const [catalog, setCatalog] = useState<HomeCatalog | null>(null);

  useLayoutEffect(() => {
    const remembered = openInDocument.get(window);
    const initialOpen = remembered ?? initialHomeOpen();
    if (remembered === undefined) rememberHome(initialOpen);
    setOpen(initialOpen);
  }, []);

  const show = useCallback(() => {
    rememberHome(true);
    setOpen(true);
  }, []);
  const close = useCallback(() => {
    if (openInDocument.get(window) === false) return;
    rememberHome(false);
    setOpen(false);
    setCatalog(null);
  }, []);

  useEffect(() => listenForNotificationNavigation(close), [close]);

  return { open, show, close, catalog, setCatalog };
}

type SidebarProps = ComponentProps<typeof SessionSidebar>;
type SelectSession = SidebarProps["onSelectSession"];
type SelectSideChat = SidebarProps["onSelectSideChat"];
type NewSession = NonNullable<SidebarProps["onNewSession"]>;

/** A user selection leaves Home, while startup restores the workspace underneath it. */
export function useHomeWorkspaceActions(close: () => void, select: SelectSession, selectSide: SelectSideChat, start: NewSession) {
  const onSelectSession = useCallback<SelectSession>((session, isRestore, ...args) => {
    if (!isRestore) close();
    select(session, isRestore, ...args);
  }, [close, select]);
  const onSelectSideChat = useCallback<SelectSideChat>((session) => {
    close();
    selectSide(session);
  }, [close, selectSide]);
  const onNewSession = useCallback<NewSession>((...args) => {
    close();
    start(...args);
  }, [close, start]);
  return { onSelectSession, onSelectSideChat, onNewSession };
}

export function useHomeCatalog(
  home: HomeSidebar | undefined,
  { families, uiState, runningIds, detailsReady, failed }: HomeCatalogSource,
  loadSessions: () => Promise<boolean>,
) {
  const open = Boolean(home?.open);
  const publish = home?.onCatalog;
  useEffect(() => {
    if (open) publish?.(homeCatalog({ families, uiState, runningIds, detailsReady, failed }));
  }, [detailsReady, failed, families, open, publish, runningIds, uiState]);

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

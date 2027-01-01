import { useEffect, useState, useRef } from "react";
import { useSessionSearchFocus } from "./use-session-search-focus";
import { loadShowIgnoredFiles, loadSidebarTab, type SidebarTab } from "@web/workspace/sidebar/sidebar-prefs";
import type { DesktopFilesView } from "../files/explorer/DesktopFiles";
import { useHasGitSection } from "@web/component-host/GitSections";
import type { FileExplorerHandle } from "../files/explorer/explorer-types";
import type { FileManagerAvailability, Props } from "./sidebar-types";

export function useSidebarPanels(props: Props) {
  const { visible = true, desktopFilesHost, desktopFilesVisible = true } = props;

  const [explorerKey, setExplorerKey] = useState(0);
  const [explorerUploadBusy, setExplorerUploadBusy] = useState(false);
  const [fileSearchOpen, setFileSearchOpen] = useState(false);
  const [sessionSearchOpen, setSessionSearchOpen] = useState(false);
  const [sessionSearchQuery, setSessionSearchQuery] = useState("");
  const [changesCount, setChangesCount] = useState(0);
  const [changesCollapsed, setChangesCollapsed] = useState(true);
  const hasGraph = useHasGitSection();
  const [desktopFilesView, setDesktopFilesView] = useState<DesktopFilesView>("files");
  useEffect(() => {
    if (!hasGraph && desktopFilesView === "graph") setDesktopFilesView("files");
  }, [hasGraph, desktopFilesView]);
  const [showIgnoredFiles, setShowIgnoredFiles] = useState(() => loadShowIgnoredFiles());
  const [explorerRefreshDone, setExplorerRefreshDone] = useState(false);
  const [fileManager, setFileManager] = useState<FileManagerAvailability | null>(null);
  const explorerRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileExplorerRef = useRef<FileExplorerHandle>(null);
  const uploadButtonRef = useRef<HTMLButtonElement>(null);

  // A null host still reserves the desktop rail while it mounts.
  const desktopFiles = desktopFilesHost !== undefined;
  const sessionTabs = !desktopFiles;
  const explorerVisible = desktopFiles ? desktopFilesVisible : visible;
  const [savedTab, setSidebarTab] = useState<SidebarTab>(() => loadSidebarTab());
  const sidebarTab = desktopFiles ? "sessions" : savedTab;
  const searchFocus = useSessionSearchFocus(visible && sessionSearchOpen && sidebarTab === "sessions");
  const sessionsTabRef = useRef<HTMLButtonElement>(null);
  const filesTabRef = useRef<HTMLButtonElement>(null);
  const sessionsPanelRef = useRef<HTMLDivElement>(null);
  const filesPanelRef = useRef<HTMLDivElement>(null);
  const panelScrollTopsRef = useRef(new WeakMap<Element, number>());

  return {
    setExplorerKey, fileManager, setFileManager, explorerVisible, setFileSearchOpen, setChangesCollapsed,
    hasGraph, setDesktopFilesView, setSessionSearchOpen, sessionTabs, setSidebarTab, sidebarTab, searchFocus,
    sessionsTabRef, filesTabRef, sessionsPanelRef, filesPanelRef, panelScrollTopsRef, sessionSearchOpen,
    sessionSearchQuery, desktopFiles, fileExplorerRef, changesCount, explorerKey, explorerUploadBusy,
    setExplorerUploadBusy, fileSearchOpen, setSessionSearchQuery, setChangesCount, changesCollapsed,
    desktopFilesView, showIgnoredFiles, setShowIgnoredFiles, explorerRefreshDone, setExplorerRefreshDone,
    explorerRefreshTimerRef, uploadButtonRef,
  };
}

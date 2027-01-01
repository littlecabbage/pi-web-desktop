import { useState, useRef, useEffect, useMemo } from "react";
import type { Tab } from "@web/workspace/tabs/TabBar";
import { isAudioPath, isVideoPath } from "@pi-web-desktop/contracts/file-types";
import { updateKeptFileTabIds, type ParkedFileWorkspace } from "@web/workspace/tabs/file-tab-state";

export function useFileTabs(isMobile: boolean, workspaceFileId: string | null) {
  // Keep up to MAX_KEPT_FILE_TABS file viewers mounted (hidden when inactive)
  // for instant switching; an evicted tab remounts from its viewerState.
  // Audio and video unmount when left, as before: a hidden player would keep
  // playing with no control in sight.
  const [fileTabs, setFileTabs] = useState<Tab[]>([]);
  const [activeFileTabId, setActiveFileTabId] = useState<string | null>(null);
  const viewerId = isMobile ? activeFileTabId : workspaceFileId;
  const [keptFileTabIds, setKeptFileTabIds] = useState<string[]>([]);
  const effectiveKeptFileTabIds = useMemo(
    () => updateKeptFileTabIds(
      keptFileTabIds,
      fileTabs.filter((tab) => tab.id === viewerId
        || !tab.filePath
        || (!isAudioPath(tab.filePath) && !isVideoPath(tab.filePath))),
      viewerId,
    ),
    [viewerId, fileTabs, keptFileTabIds],
  );
  useEffect(() => {
    if (effectiveKeptFileTabIds !== keptFileTabIds) {
      setKeptFileTabIds(effectiveKeptFileTabIds);
    }
  }, [effectiveKeptFileTabIds, keptFileTabIds]);
  const mountedFileTabs = useMemo(() => {
    const keptSet = new Set(effectiveKeptFileTabIds);
    // Render in stable `fileTabs` order so toggling tabs never reorders DOM
    // nodes (which would reload embedded HTML/PDF iframes).
    return fileTabs.filter((tab) => Boolean(tab.filePath) && keptSet.has(tab.id));
  }, [effectiveKeptFileTabIds, fileTabs]);
  const fileWorkspaceStatesRef = useRef(new Map<string, ParkedFileWorkspace>());
  // Bumped on every workspace switch. The active viewer reports its state as
  // it unmounts, tagged with the generation it rendered in, so the report of a
  // tab just parked goes to its workspace, not to a same-path tab restored.
  const [fileWorkspaceGeneration, setFileWorkspaceGeneration] = useState(0);
  const fileWorkspaceGenerationRef = useRef(0);

  return {
    fileTabs, activeFileTabId, setActiveFileTabId, setFileTabs, viewerId, setKeptFileTabIds,
    fileWorkspaceStatesRef, setFileWorkspaceGeneration, fileWorkspaceGenerationRef, mountedFileTabs,
    fileWorkspaceGeneration,
  };
}

import { useState, useRef } from "react";
import { useWorktreeListing } from "@web/workspace/projects/useWorktreeListing";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { useIsMobile, useTouchRows } from "@/hooks/useIsMobile";
import type { ProjectWorktreePickerHandle } from "../projects/ProjectWorktreePicker";
import type { Props } from "./sidebar-types";

export function useProjectPicker(props: Props) {
  const { refreshKey } = props;

  const { t } = useI18n();
  const isMobile = useIsMobile();
  // The session list's touch layout (tall rows, ⋯ always shown) follows a
  // finger, not only a phone's width: the CSS row sizes' switch.
  const touchRows = useTouchRows();
  const [selectedCwd, setSelectedCwd] = useState<string | null>(null);
  const [homeDir, setHomeDir] = useState<string>("");
  // The files tab's project and worktree picker.
  const filesPickerRef = useRef<ProjectWorktreePickerHandle>(null);
  const {
    worktreeState,
    worktreeLoadingCwd,
    removedCwd,
    nonGitCwdsRef,
    currentWorktreePath,
    reloadWorktrees,
    addListedWorktree,
  } = useWorktreeListing(selectedCwd, refreshKey);

  return {
    setSelectedCwd, t, setHomeDir, selectedCwd, worktreeState, removedCwd, currentWorktreePath,
    reloadWorktrees, addListedWorktree, worktreeLoadingCwd, nonGitCwdsRef, filesPickerRef, isMobile, touchRows,
    homeDir,
  };
}

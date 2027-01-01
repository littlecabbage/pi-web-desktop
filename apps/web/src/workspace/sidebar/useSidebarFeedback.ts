import { useEffect, useState, useCallback, useRef } from "react";
import { focusIfLost } from "@web/platform/stacked-dialog";
import { useCustomProjectPath } from "@web/workspace/projects/useCustomProjectPath";
import type { FileExplorerToast } from "../files/explorer/explorer-types";
import type { SessionTreeReveal } from "./tree-types";
import { menuFocusReturnTarget } from "./SidebarMenu";
import type { SidebarToastAction, SidebarToastData } from "./SidebarToast";
import type { Props, SidebarMenuState } from "./sidebar-types";
import type { useProjectPicker } from "./useProjectPicker";

export function useSidebarFeedback(props: Props, projectPicker: ReturnType<typeof useProjectPicker>) {
  const { selectedSessionId, mountedSessionId } = props;
  const { setSelectedCwd } = projectPicker;

  // Row states that must survive virtualization live here, not in the rows.
  const [renamingRootId, setRenamingRootId] = useState<string | null>(null);
  const [renamingProjectKey, setRenamingProjectKey] = useState<string | null>(null);
  const [confirmDeleteRootId, setConfirmDeleteRootId] = useState<string | null>(null);
  const [menu, setMenu] = useState<SidebarMenuState | null>(null);
  // A row the main tree should scroll to (a fork's new row); see
  // SessionTreeReveal. Held until the tree says it is done with it.
  const [treeReveal, setTreeReveal] = useState<SessionTreeReveal | null>(null);
  const treeRevealIdRef = useRef(0);
  const handleRevealHandled = useCallback((id: number) => {
    setTreeReveal((current) => (current?.id === id ? null : current));
  }, []);
  // The archive view's own: a project's "View archived" puts its header on top.
  const [archiveReveal, setArchiveReveal] = useState<SessionTreeReveal | null>(null);
  const handleArchiveRevealHandled = useCallback((id: number) => {
    setArchiveReveal((current) => (current?.id === id ? null : current));
  }, []);
  const selectedSessionIdRef = useRef(selectedSessionId);
  selectedSessionIdRef.current = selectedSessionId;
  const mountedSessionIdRef = useRef(mountedSessionId ?? selectedSessionId);
  mountedSessionIdRef.current = mountedSessionId ?? selectedSessionId;
  const [toast, setToast] = useState<SidebarToastData | null>(null);
  const toastIdRef = useRef(0);
  const showToast = useCallback((message: string, actions: SidebarToastAction[] = [], tail?: string) => {
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, message, ...(tail ? { tail } : {}), actions });
  }, []);
  // The file explorer's notices (a move's Undo, an upload's result): the same
  // toast, at the bottom of the files rather than the sessions. A question
  // (Replace or Skip) waits for its answer: later notices queue behind it
  // instead of replacing it, which would drop its upload unanswered.
  const [fileToast, setFileToast] = useState<SidebarToastData | null>(null);
  const fileQuestionShownRef = useRef(false);
  const fileToastQueueRef = useRef<FileExplorerToast[]>([]);
  const putFileToast = useCallback((next: FileExplorerToast | null) => {
    fileQuestionShownRef.current = next?.question === true;
    if (!next) {
      setFileToast(null);
      return;
    }
    toastIdRef.current += 1;
    const sticky = next.sticky || next.question;
    setFileToast({ id: toastIdRef.current, message: next.message, actions: next.actions ?? [], ...(sticky ? { sticky: true } : {}) });
  }, []);
  const showFileToast = useCallback((next: FileExplorerToast) => {
    if (fileQuestionShownRef.current) fileToastQueueRef.current.push(next);
    else putFileToast(next);
  }, [putFileToast]);
  const dismissFileToast = useCallback(() => {
    putFileToast(fileToastQueueRef.current.shift() ?? null);
  }, [putFileToast]);
  const [uiWriteFailures, setUiWriteFailures] = useState(0);
  const shownUiWriteFailuresRef = useRef(0);
  // Count requests even when the desktop rail is already visible.
  const filesFocusRef = useRef<"project-button" | "project-list" | null>(null);
  const [filesFocusRequest, setFilesFocusRequest] = useState(0);
  const contextMenuFocusRef = useRef<HTMLElement | null>(null);

  // Focus to settle once a change is on the page, after the control that had
  // it went away with that change (a toast's button, a delete confirmation's
  // Cancel, the folder picker). Only focus that fell to <body> moves
  // (focusIfLost): focus the user put elsewhere stays.
  const focusAfterCommitRef = useRef<(() => HTMLElement | null) | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const focusAfterCommit = useCallback((target: () => HTMLElement | null) => {
    focusAfterCommitRef.current = target;
    setFocusRequest((count) => count + 1);
  }, []);
  useEffect(() => {
    const target = focusAfterCommitRef.current;
    focusAfterCommitRef.current = null;
    if (target) focusIfLost(document, target());
  }, [focusRequest]);
  // The picker gives focus back to its opener, as a menu does.
  const focusOpenerAfterCommit = useCallback((target: () => HTMLElement | null) => {
    focusAfterCommit(() => menuFocusReturnTarget(target()));
  }, [focusAfterCommit]);

  // The folder picker and "Use default directory" (apps/web/src/workspace/projects/useCustomProjectPath.ts):
  // a folder validated for the files tab becomes the sidebar's cwd; the
  // composer's bar gets its own. Also the project identity learned last.
  const {
    open: customPathOpen,
    value: customPathValue,
    error: customPathError,
    validating: customPathValidating,
    validatedProject,
    commit: commitCustomPath,
    openForFiles: handleCustomPathClick,
    openForNewSession: openFolderForNewSession,
    openDefaultDirectory,
    openDefaultDirectoryForNewSession,
    openStarterProjectForNewSession,
    cancel: cancelCustomPath,
    rememberProject,
  } = useCustomProjectPath({ onSelectCwd: setSelectedCwd, focusAfterCommit: focusOpenerAfterCommit });

  return {
    selectedSessionIdRef, mountedSessionIdRef, showToast, validatedProject, openFolderForNewSession,
    openDefaultDirectoryForNewSession, openStarterProjectForNewSession, rememberProject, setMenu,
    setTreeReveal, treeRevealIdRef, setArchiveReveal, uiWriteFailures, setUiWriteFailures,
    shownUiWriteFailuresRef, setRenamingRootId, setRenamingProjectKey, setConfirmDeleteRootId,
    focusAfterCommit, renamingRootId, confirmDeleteRootId, contextMenuFocusRef, menu, filesFocusRef,
    filesFocusRequest, setFilesFocusRequest, renamingProjectKey, treeReveal, handleRevealHandled,
    archiveReveal, handleArchiveRevealHandled, toast, setToast, fileToast, showFileToast, dismissFileToast,
    customPathOpen, customPathValue, customPathError, customPathValidating, commitCustomPath,
    handleCustomPathClick, openDefaultDirectory, cancelCustomPath,
  };
}

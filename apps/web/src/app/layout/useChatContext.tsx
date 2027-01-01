import { useEffect, useMemo } from "react";
import { projectNameOf } from "@web/workspace/sidebar/session-tree";
import { NewSessionContextBar } from "@web/workspace/projects/NewSessionContextBar";
import { useNoModelsAvailable } from "@web/models/onboarding/ModelOnboarding";
import { showsProjectPlaceholder } from "@web/models/onboarding/model-onboarding";
import { contextForCwd } from "@web/workspace/projects/new-session-context";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useNavigationState } from "../navigation/useNavigationState";
import type { useSettingsState } from "../panels/useSettingsState";
import type { useTopPanels } from "../panels/useTopPanels";
import type { useWorkspaceTabs } from "@web/workspace/tabs/useWorkspaceTabs";
import type { useSideTabRestore } from "../navigation/useSideTabRestore";
import type { useNewSessionContext } from "../navigation/useNewSessionContext";

export function useChatContext({
  initialization, selection, navigation, settings, panels, workspaceState, sideRestore, newSessionContext,
}: {
  initialization: ReturnType<typeof useAppInitialization>;
  selection: ReturnType<typeof useSessionSelection>;
  navigation: ReturnType<typeof useNavigationState>;
  settings: ReturnType<typeof useSettingsState>;
  panels: ReturnType<typeof useTopPanels>;
  workspaceState: ReturnType<typeof useWorkspaceTabs>;
  sideRestore: ReturnType<typeof useSideTabRestore>;
  newSessionContext: ReturnType<typeof useNewSessionContext>;
}) {
  const { initialNavigation, isMobile } = initialization;
  const { selectedSession, sessionCatalog, catalogLoaded } = selection;
  const { sidebarNewSessionContext, newSessionMoveRef, newSessionBarFocusRef } = navigation;
  const { modelsRefreshKey } = settings;
  const { setActiveTopPanel } = panels;
  const { activeCwd } = workspaceState;
  const { initialSessionRestored } = sideRestore;
  const {
    effectiveNewSessionCwd, handlePickNewSessionContext, handleOpenFolderForNewSession,
    handleDefaultDirectoryForNewSession, handleRefreshNewSessionWorktrees, handleCreateNewSessionWorktree,
    handleNewSessionBarFocusDone,
  } = newSessionContext;

  const chatCwd = selectedSession?.cwd ?? effectiveNewSessionCwd;
  const chatContext = chatCwd ? contextForCwd(sidebarNewSessionContext, chatCwd, newSessionMoveRef.current) : null;
  const workspaceProjectName = chatContext
    ? (chatContext.project.alias?.trim() || projectNameOf(chatContext.project.root))
    : null;
  const workspaceBranch = chatContext?.worktrees?.find(
    (worktree) => worktree.path === (chatContext.currentWorktreePath ?? chatContext.cwd),
  )?.branch ?? null;
  // A session just created has no projectKey until the session list answers.
  const chatProjectKey = selectedSession?.projectKey ?? chatContext?.project.key ?? null;
  const newSessionContextBar = selectedSession === null && chatContext ? (
    <NewSessionContextBar
      context={chatContext}
      mobile={isMobile}
      initialFocus={newSessionBarFocusRef.current}
      onInitialFocusDone={handleNewSessionBarFocusDone}
      onPick={handlePickNewSessionContext}
      onUseDefaultDirectory={handleDefaultDirectoryForNewSession}
      onOpenFolder={handleOpenFolderForNewSession}
      onRefreshWorktrees={handleRefreshNewSessionWorktrees}
      onCreateWorktree={handleCreateNewSessionWorktree}
    />
  ) : null;
  const showChat = selectedSession !== null || effectiveNewSessionCwd !== null;
  const projectTrustCwd = selectedSession?.cwd ?? effectiveNewSessionCwd;
  const hasRecentProjects = useMemo(
    () => sessionCatalog.some((session) => Boolean(session.projectRoot ?? session.cwd)),
    [sessionCatalog],
  );
  // While restoring initial session or waiting for the first session list to pick a project,
  // hold off on the no-project onboarding cards so returning users do not see them flash.
  const showPlaceholder = showsProjectPlaceholder({
    initialSessionRestored,
    showChat,
    catalogLoaded,
    activeCwd,
    requestedCwd: initialNavigation.requestedCwd,
    hasRecentProjects,
  });
  // "Get started" before a project is picked: the model step's grey title while none is available.
  const noModelsAvailable = useNoModelsAvailable(showPlaceholder && !activeCwd, modelsRefreshKey);

  // The Debug button shows with a chat only: without one, its panel would have nothing to close it.
  useEffect(() => {
    if (!showChat) setActiveTopPanel((panel) => panel === "debug" ? null : panel);
  }, [showChat, setActiveTopPanel]);

  return {
    projectTrustCwd, showChat, chatCwd, workspaceProjectName, workspaceBranch, chatProjectKey,
    newSessionContextBar, showPlaceholder, noModelsAvailable,
  };
}

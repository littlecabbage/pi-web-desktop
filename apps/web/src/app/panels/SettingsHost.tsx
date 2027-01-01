import { SettingsPanel, ProjectTrustDialog } from "../lazy-panels";
import type { useNotificationSettings } from "../notifications/useNotificationSettings";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useNavigationState } from "../navigation/useNavigationState";
import type { useSettingsState } from "./useSettingsState";
import type { useChatContext } from "../layout/useChatContext";
import type { useProjectTrust } from "@web/settings/security/useProjectTrust";

export function SettingsHost({ preferences, selection, navigation, settings, chatContextState, trust }: {
  preferences: ReturnType<typeof useNotificationSettings>;
  selection: ReturnType<typeof useSessionSelection>;
  navigation: ReturnType<typeof useNavigationState>;
  settings: ReturnType<typeof useSettingsState>;
  chatContextState: ReturnType<typeof useChatContext>;
  trust: ReturnType<typeof useProjectTrust>;
}) {
  const { quoteSelectionEnabled, handleQuoteSelectionChange } = preferences;
  const { selectedSession } = selection;
  const { setSessionKey } = navigation;
  const {
    settingsSection, setSettingsSection, settingsModelsTarget, setSettingsModelsTarget, settingsOpenAtHome,
    setModelsRefreshKey,
  } = settings;
  const { projectTrustCwd } = chatContextState;
  const {
    projectTrust, setProjectTrust, projectTrustDialogOpen, setProjectTrustDialogOpen, projectTrustBusy,
    projectTrustError, handleTrustProject, openProjectTrustDialog, handleProjectTrustChanged,
  } = trust;
  return (
    <>
      {settingsSection && (
        <SettingsPanel
          cwd={projectTrustCwd}
          sessionId={selectedSession?.id ?? null}
          initialSection={settingsSection}
          modelsTarget={settingsModelsTarget}
          openAtHome={settingsOpenAtHome}
          quoteSelectionEnabled={quoteSelectionEnabled}
          onQuoteSelectionChange={handleQuoteSelectionChange}
          onClose={() => {
            setSettingsSection(null);
            setSettingsModelsTarget(null);
            setModelsRefreshKey((key) => key + 1);
          }}
          onSessionReloaded={() => setSessionKey((key) => key + 1)}
          projectTrust={projectTrust}
          onOpenTrustDialog={openProjectTrustDialog}
          onProjectTrustChanged={handleProjectTrustChanged}
        />
      )}
      {/* After Settings, so it opens above it (z-index 1100 over 1000) when Settings › MCP asks for it. */}
      {projectTrustDialogOpen && projectTrustCwd && (
        <ProjectTrustDialog
          cwd={projectTrustCwd}
          busy={projectTrustBusy}
          error={projectTrustError}
          onCancel={() => {
            if (!projectTrustBusy) setProjectTrustDialogOpen(false);
          }}
          onConfirm={() => void handleTrustProject()}
          onStatus={setProjectTrust}
        />
      )}
    </>
  );
}

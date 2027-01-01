import { useState } from "react";
import type { ModelsSettingsTarget, SettingsSection } from "@pi-web-desktop/component-sdk/settings-navigation";

export function useSettingsState() {

  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null);
  const [settingsModelsTarget, setSettingsModelsTarget] = useState<ModelsSettingsTarget | null>(null);
  // The plain Settings button opens a phone's Settings on its list of sections; shortcuts open theirs.
  const [settingsOpenAtHome, setSettingsOpenAtHome] = useState(false);
  const [modelsRefreshKey, setModelsRefreshKey] = useState(0);

  return {
    setSettingsSection, setSettingsModelsTarget, setSettingsOpenAtHome, settingsSection, modelsRefreshKey,
    setModelsRefreshKey, settingsModelsTarget, settingsOpenAtHome,
  };
}

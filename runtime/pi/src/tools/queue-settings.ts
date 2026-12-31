import { existsSync } from "node:fs";
import { applyQueueModeUpdate, queueModes, type QueueModes } from "@pi-web-desktop/core/config/queue-modes";
import { getGlobalSettingsPath, readGlobalSettings, updateGlobalSettings } from "./global-settings-file.ts";

export function readQueueModes(settingsPath = getGlobalSettingsPath()): Promise<QueueModes> {
  return readGlobalSettings(settingsPath, queueModes);
}

export async function writeQueueModes(update: Partial<QueueModes>, settingsPath = getGlobalSettingsPath()): Promise<void> {
  // Pi's defaults don't require creating a settings file.
  if (Object.values(update).includes("all") || existsSync(settingsPath)) {
    await updateGlobalSettings(settingsPath, (settings) => applyQueueModeUpdate(settings, update));
  }
}

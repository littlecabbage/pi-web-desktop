// Settings › General's choices for pi's own `steeringMode` (#1771) and
// `followUpMode`, the TUI's /settings "Steering mode" and "Follow-up mode":
// how many queued steers or follow-ups a turn takes. Written to the global
// settings.json under the lock pi's SettingsManager takes; "one-at-a-time" is
// pi's default, so choosing it removes the key. A project's .pi/settings.json
// still overrides them, as in pi. pi reads an older file's `queueMode` as
// `steeringMode` (SettingsManager.migrateSettings) and drops it.

type QueueMode = "one-at-a-time" | "all";
export type QueueModes = { steeringMode: QueueMode; followUpMode: QueueMode };
const KEYS = ["steeringMode", "followUpMode"] as const;

function queueMode(value: unknown): QueueMode {
  return value === "all" ? "all" : "one-at-a-time";
}

export function queueModes(settings: Record<string, unknown>): QueueModes {
  return {
    steeringMode: queueMode("steeringMode" in settings ? settings.steeringMode : settings.queueMode),
    followUpMode: queueMode(settings.followUpMode),
  };
}

export function parseQueueModeUpdate(body: unknown): { update: Partial<QueueModes> } | { error: string } {
  const update: Partial<QueueModes> = {};
  for (const key of KEYS) {
    const value = (body as Record<string, unknown> | null)?.[key];
    if (value === undefined) continue;
    if (value !== "one-at-a-time" && value !== "all") {
      return { error: `${key} must be "one-at-a-time" or "all"` };
    }
    update[key] = value;
  }
  if (Object.keys(update).length === 0) {
    return { error: "Nothing to change: give steeringMode or followUpMode" };
  }
  return { update };
}

export function applyQueueModeUpdate(settings: Record<string, unknown>, update: Partial<QueueModes>): void {
  for (const key of KEYS) {
    const mode = update[key];
    if (mode === "all") settings[key] = "all";
    else if (mode) delete settings[key];
  }
  if (update.steeringMode) delete settings.queueMode;
}

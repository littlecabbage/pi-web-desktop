import type { AgentSessionLike } from "../tools/pi-types.ts";

type ParkedMessage = { message: string; streamingBehavior?: "steer" | "followUp" };

/** Parked prompts as queue rows: a plain one is a steer, as the TUI parks Enter during compaction. */
export function parkedQueueMessages(entries: readonly ParkedMessage[]): { steering: string[]; followUp: string[] } {
  const steering: string[] = [];
  const followUp: string[] = [];
  for (const entry of entries) {
    (entry.streamingBehavior === "followUp" ? followUp : steering).push(entry.message);
  }
  return { steering, followUp };
}

/**
 * Images on pi's queued steers and follow-ups. `clearQueue()` returns their
 * texts only; the full user messages (content blocks) sit in the agent's
 * export function PendingMessageQueues, so read them before clearing. An extension's
 * custom message waits there too, and `clearQueue()` returns no text for it:
 * its images are not the user's to get back.
 */
export function queuedAgentImages(sdkAgent: AgentSessionLike["agent"]): Array<{ data: string; mimeType: string }> {
  const agent = sdkAgent as unknown as {
    steeringQueue?: { messages?: readonly { role?: unknown; content?: unknown }[] };
    followUpQueue?: { messages?: readonly { role?: unknown; content?: unknown }[] };
  };
  const images: Array<{ data: string; mimeType: string }> = [];
  for (const queue of [agent.steeringQueue, agent.followUpQueue]) {
    for (const message of queue?.messages ?? []) {
      if (message.role !== "user" || !Array.isArray(message.content)) continue;
      for (const block of message.content) {
        if (!block || typeof block !== "object") continue;
        const { type, data, mimeType } = block as { type?: unknown; data?: unknown; mimeType?: unknown };
        if (type === "image" && typeof data === "string" && typeof mimeType === "string") {
          images.push({ data, mimeType });
        }
      }
    }
  }
  return images;
}

/** pi's own queue plus the prompts parked during compaction, as the TUI's `getAllQueuedMessages()`. */
export function mergedQueuedMessages(
  session: Pick<AgentSessionLike, "getSteeringMessages" | "getFollowUpMessages">,
  entries: readonly ParkedMessage[],
): { steering: string[]; followUp: string[] } {
  const parked = parkedQueueMessages(entries);
  return {
    steering: [...session.getSteeringMessages(), ...parked.steering],
    followUp: [...session.getFollowUpMessages(), ...parked.followUp],
  };
}

/**
 * Settings › General changed pi's global `steeringMode` or `followUpMode`: each open
 * session takes the values its own settings resolve now (a project's .pi/settings.json
 * still wins), as pi's TUI applies its /settings choice to the running session at once.
 * Queued messages stay queued; they go out by the new mode.
 */
export async function applyQueueModes(
  sessions: Iterable<{ isAlive(): boolean; inner: Pick<AgentSessionLike, "settingsManager" | "agent"> }>,
): Promise<void> {
  await Promise.all(Array.from(sessions, async (wrapper) => {
    if (!wrapper.isAlive()) return;
    const { settingsManager, agent } = wrapper.inner;
    try {
      await settingsManager.reload();
      agent.steeringMode = settingsManager.getSteeringMode();
      agent.followUpMode = settingsManager.getFollowUpMode();
    } catch {
      // Unreadable settings keep this session's mode until it reloads.
    }
  }));
}

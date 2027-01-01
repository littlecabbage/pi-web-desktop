import type { AgentMessage } from "@pi-web-desktop/session-content/types";
import { userMessageKey } from "@web/sessions/recovery/prompt-recovery";

/** The messages without that one (by identity, its last occurrence); the same array when it is absent. */
export function withoutMessage(messages: AgentMessage[], message: AgentMessage): AgentMessage[] {
  const index = messages.lastIndexOf(message);
  return index === -1 ? messages : [...messages.slice(0, index), ...messages.slice(index + 1)];
}

export function countUserMessages(messages: readonly AgentMessage[], key: string): number {
  return messages.reduce((count, message) => (
    message.role === "user" && userMessageKey(message) === key ? count + 1 : count
  ), 0);
}

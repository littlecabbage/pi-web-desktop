import type { MessageKey } from "@pi-web-desktop/i18n/types";

export type BuiltinSlashCommand = {
  name: string;
  /** Its description's message key. */
  description: MessageKey;
  source: "builtin";
  availableWhileStreaming?: boolean;
};

export const BUILTIN_SLASH_COMMANDS: BuiltinSlashCommand[] = [
  { name: "compact", description: "chat.commandCompact", source: "builtin" },
  { name: "auto-compact", description: "chat.commandAutoCompact", source: "builtin" },
  { name: "reload", description: "chat.commandReload", source: "builtin" },
  { name: "name", description: "chat.commandName", source: "builtin" },
  { name: "session", description: "chat.commandSession", source: "builtin", availableWhileStreaming: true },
  { name: "copy", description: "chat.commandCopy", source: "builtin", availableWhileStreaming: true },
  { name: "clone", description: "chat.commandClone", source: "builtin" },
  // A side chat forks the session while it runs (ADR 0007): the primary use
  // case is a side question during a long parent run, so it must be offered
  // mid-stream. The fork is file-level, never touching the running agent.
  { name: "side", description: "chat.commandSide", source: "builtin", availableWhileStreaming: true },
];

export function getBuiltinSlashCommand(message: string): BuiltinSlashCommand | undefined {
  const match = message.trim().match(/^\/([^\s]+)(?:\s|$)/);
  if (!match) return undefined;
  return BUILTIN_SLASH_COMMANDS.find((command) => command.name === match[1]);
}

import type { ToolClocks } from "@web/sessions/stream/tool-clock";
import type { WrittenFile } from "@web/chat/messages/turn-written-files";
import type { FileLinkTarget } from "@web/content/file-links/file-links";
import type { AgentMessage, UserMessage, ToolResultMessage, AssistantContentBlock } from "@pi-web-desktop/session-content/types";

export interface Props {
  message: AgentMessage;
  isStreaming?: boolean;
  toolResults?: Map<string, ToolResultMessage>;
  modelNames?: Record<string, string>;
  cwd?: string;
  onOpenFile?: (filePath: string, target?: FileLinkTarget) => void;
  onOpenSubagent?: (sessionId: string, label: string) => void;
  entryId?: string;
  searchBlock?: AssistantContentBlock;
  /** `message` as the composer takes it back: pi's /fork puts the forked message in the editor. */
  onFork?: (entryId: string, message: UserMessage) => void;
  /** The entry "New session" forks from while `entryId` is unknown: a user message sent during the run (#1746). */
  forkEntryId?: string;
  forking?: boolean;
  onEditContent?: (message: UserMessage, entryId: string) => void;
  onCancelEdit?: () => void;
  isEditing?: boolean;
  showTimestamp?: boolean;
  prevTimestamp?: number;
  sessionId?: string;
  /**
   * Files this turn wrote, derived by the caller from the whole turn's
   * successful write/edit tool calls. ChatWindow computes this because the
   * saved-message path splits tool calls into their own entries, leaving the
   * final answer text-only.
   */
  writtenFiles?: WrittenFile[];
  /** The whole turn's time, for a final answer with no process details to show it. */
  turnDurationMs?: number;
  /** Running tool calls' clocks, for the cards still waiting for their result message. */
  toolClocks?: ToolClocks;
  onCompact?: () => void;
  isCompacting?: boolean;
  compactError?: string | null;
}

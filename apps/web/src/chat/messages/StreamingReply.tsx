import { memo, useLayoutEffect } from "react";
import type { ToolResultMessage } from "@pi-web-desktop/session-content/types";
import type { FileLinkTarget } from "@web/content/file-links/file-links";
import { MessageView } from "./MessageView";
import { selectStreamingMessage, useStreamingSelector } from "@web/sessions/stream/useStreamingSelector";
import type { StreamingStore } from "@web/sessions/stream/streaming-message";
import { streamRateKey } from "@web/chat/messages/stream-token-rate";

export const StreamingReply = memo(function StreamingReply({ store, onCommit, toolResults, modelNames, cwd, onOpenFile, onOpenSubagent }: {
  store: StreamingStore;
  /** Runs after each chunk is in the DOM. */
  onCommit: () => void;
  toolResults: Map<string, ToolResultMessage>;
  modelNames: Record<string, string>;
  cwd?: string;
  onOpenFile?: (filePath: string, target?: FileLinkTarget) => void;
  onOpenSubagent?: (sessionId: string, label: string) => void;
}) {
  const message = useStreamingSelector(store, selectStreamingMessage);
  useLayoutEffect(onCommit, [message, onCommit]);
  if (!message) return null;
  return <MessageView key={streamRateKey(message)} message={message} toolResults={toolResults} isStreaming modelNames={modelNames} cwd={cwd} onOpenFile={onOpenFile} onOpenSubagent={onOpenSubagent} />;
});

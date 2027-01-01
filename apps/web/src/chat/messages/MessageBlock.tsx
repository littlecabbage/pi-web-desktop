import { stripAnsi } from "@pi-web-desktop/session-content/ansi";
import type { ToolClocks } from "@web/sessions/stream/tool-clock";
import type { FileLinkTarget } from "@web/content/file-links/file-links";
import type { ToolResultMessage, AssistantContentBlock, TextContent, ToolCallContent, ThinkingContent } from "@pi-web-desktop/session-content/types";
import { SafeMarkdownBody } from "./SafeMarkdownBody";
import { ThinkingBlock } from "./ThinkingBlock";
import { ToolCallBlock } from "../tools/ToolCallBlock";

export function BlockView({ block, searchTarget, toolResults, toolsNotRun, isStreaming, streamingDuration, toolCallDurations, toolCallStarts, stepStartedAt, toolClocks, cwd, onOpenFile, onOpenSubagent, sessionId, entryId, blockIndex }: { block: AssistantContentBlock; searchTarget?: boolean; toolResults?: Map<string, ToolResultMessage>; toolsNotRun?: boolean; isStreaming?: boolean; streamingDuration?: number; toolCallDurations?: Map<string, number>; toolCallStarts?: Map<string, number>; stepStartedAt?: number; toolClocks?: ToolClocks; cwd?: string; onOpenFile?: (filePath: string, target?: FileLinkTarget) => void; onOpenSubagent?: (sessionId: string, label: string) => void; sessionId?: string; entryId?: string; blockIndex: number }) {
  if (block.type === "text") {
    return <div data-message-text data-search-target={searchTarget || undefined}><TextBlock block={block as TextContent} isStreaming={isStreaming} cwd={cwd} onOpenFile={onOpenFile} /></div>;
  }
  if (block.type === "thinking") {
    return <ThinkingBlock block={block as ThinkingContent} duration={streamingDuration} startedAt={stepStartedAt} sessionId={sessionId} entryId={entryId} blockIndex={blockIndex} />;
  }
  if (block.type === "toolCall") {
    const tc = block as ToolCallContent;
    const result = toolResults?.get(tc.toolCallId);
    const duration = toolCallDurations?.get(tc.toolCallId);
    return <ToolCallBlock block={tc} result={result} notRun={toolsNotRun} duration={duration} startedAt={toolCallStarts?.get(tc.toolCallId)} clock={toolClocks?.get(tc.toolCallId)} onOpenSubagent={onOpenSubagent} />;
  }
  return null;
}

function TextBlock({ block, isStreaming, cwd, onOpenFile }: { block: TextContent; isStreaming?: boolean; cwd?: string; onOpenFile?: (filePath: string, target?: FileLinkTarget) => void }) {
  // pi's TUI hands the text to the terminal, which draws a model's escape sequences as styling;
  // a browser would show them as raw "[38;5;5m" (#1753).
  return <SafeMarkdownBody isStreaming={isStreaming} cwd={cwd} onOpenFile={onOpenFile}>{stripAnsi(block.text)}</SafeMarkdownBody>;
}

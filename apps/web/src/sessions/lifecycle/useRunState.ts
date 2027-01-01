import type { AgentPhase, SlashCommandInfo } from "../commands/command-types";
import { useNoticeQueue } from "../notices/useNoticeQueue";
import { useState, useRef } from "react";
import { CONFIGURED_TOOL_PRESET, type ToolPreset } from "@pi-web-desktop/contracts/tool-presets";
import type { SessionStatsInfo } from "@pi-web-desktop/contracts/sessions";
import { createStreamingStore } from "@web/sessions/stream/streaming-message";
import type { QueuedMessages, CompactResultInfo, PendingBash } from "../session-types";

export function useRunState() {

  // Outside React state: a streamed chunk must not re-render the whole chat (see StreamingStore).
  const [streamingStore] = useState(createStreamingStore);
  const dispatch = streamingStore.dispatch;
  const [agentRunning, setAgentRunning] = useState(false);
  const [bashRunning, setBashRunning] = useState(false);
  const [pendingBash, setPendingBash] = useState<PendingBash | null>(null);
  const [toolPreset, setToolPreset] = useState<ToolPreset>(CONFIGURED_TOOL_PRESET);
  const [promptMissingCwd, setPromptMissingCwd] = useState<string | null>(null);
  const [retryInfo, setRetryInfo] = useState<{ attempt: number; maxAttempts: number; errorMessage?: string } | null>(null);
  const [contextUsage, setContextUsage] = useState<{ percent: number | null; contextWindow: number; tokens: number | null } | null>(null);
  // Active time read from the live state, with the session it belongs to: the
  // panel's snapshot is older than the transcript on screen, and this is what
  // keeps the value current while a run appends entries (#1334).
  const [liveTotalActiveMs, setLiveTotalActiveMs] = useState<{ sessionId: string; value: number } | null>(null);
  const contextUsageRequestIdRef = useRef(0);
  // Highest request id whose reply was applied. A reply applies only when it
  // is newer, so a failed newer read never discards an older good one.
  const contextUsageAppliedIdRef = useRef(0);
  const [systemPrompt, setSystemPrompt] = useState<string | null>(null);
  const [forkingEntryId, setForkingEntryId] = useState<string | null>(null);
  const [isCompacting, setIsCompacting] = useState(false);

  const [compactError, setCompactError] = useState<string | null>(null);
  const [compactResult, setCompactResult] = useState<CompactResultInfo | null>(null);
  const [agentPhase, setAgentPhase] = useState<AgentPhase>(null);
  const [slashCommands, setSlashCommands] = useState<SlashCommandInfo[]>([]);
  const [slashCommandsLoading, setSlashCommandsLoading] = useState(false);
  const { notices, addNotice, dismissNotice, setNoticePaused } = useNoticeQueue();
  const [sessionStatsOverride, setSessionStatsOverride] = useState<SessionStatsInfo | null>(null);
  const [queuedMessages, setQueuedMessages] = useState<QueuedMessages>({ steering: [], followUp: [] });

  return {
    addNotice, promptMissingCwd, isCompacting, agentRunning, setAgentRunning, bashRunning, setIsCompacting,
    setAgentPhase, setToolPreset, contextUsage, setContextUsage, liveTotalActiveMs, setLiveTotalActiveMs,
    contextUsageRequestIdRef, contextUsageAppliedIdRef, sessionStatsOverride, setPendingBash, setSystemPrompt,
    setQueuedMessages, toolPreset, setSlashCommands, setSlashCommandsLoading, dispatch, setBashRunning,
    setRetryInfo, setCompactError, setCompactResult, setPromptMissingCwd, pendingBash, setForkingEntryId,
    setSessionStatsOverride, systemPrompt, compactResult, streamingStore, retryInfo, forkingEntryId,
    compactError, agentPhase, slashCommands, slashCommandsLoading, notices, dismissNotice, setNoticePaused,
    queuedMessages,
  };
}

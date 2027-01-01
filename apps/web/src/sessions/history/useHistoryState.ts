import { useState } from "react";
import type { AgentMessage, ToolResultMessage } from "@pi-web-desktop/session-content/types";
import { NO_TOOL_CLOCKS, type ToolClocks } from "@web/sessions/stream/tool-clock";
import type { SessionScope, SessionData } from "../session-types";

export function useHistoryState(scope: SessionScope) {
  const { isNew } = scope;

  const [data, setData] = useState<SessionData | null>(null);
  const [loading, setLoading] = useState(!isNew);
  const [error, setError] = useState<string | null>(null);
  const [activeLeafId, setActiveLeafId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [activeToolResults, setActiveToolResults] = useState<Map<string, ToolResultMessage>>(new Map());
  // Running tool calls' clocks, on `performance.now()` (apps/web/src/sessions/stream/tool-clock.ts).
  const [toolClocks, setToolClocks] = useState<ToolClocks>(NO_TOOL_CLOCKS);
  const [entryIds, setEntryIds] = useState<string[]>([]);
  // Entry ids that took over a run's message keys when the file was read again (apps/web/src/sessions/stream/message-keys.ts).
  const [messageKeyAliases, setMessageKeyAliases] = useState<ReadonlyMap<string, string>>(() => new Map());
  // Entry ids of user messages sent during the run, for their "New session" only (withLiveUserEntryId()).
  const [liveUserEntryIds, setLiveUserEntryIds] = useState<ReadonlyMap<AgentMessage, string>>(() => new Map());
  const [historyCursor, setHistoryCursor] = useState<string | null>(null);
  const [hasEarlierMessages, setHasEarlierMessages] = useState(false);
  const [earlierTurnCount, setEarlierTurnCount] = useState(0);

  return {
    data, activeLeafId, messages, entryIds, historyCursor, hasEarlierMessages, earlierTurnCount, setData,
    setLoading, setError, setActiveLeafId, setMessages, setEntryIds, setMessageKeyAliases, setLiveUserEntryIds,
    setHistoryCursor, setHasEarlierMessages, setEarlierTurnCount, setActiveToolResults, setToolClocks, loading,
    error, activeToolResults, toolClocks, messageKeyAliases, liveUserEntryIds,
  };
}

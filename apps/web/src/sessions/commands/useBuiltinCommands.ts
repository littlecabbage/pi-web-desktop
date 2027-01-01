import type { BuiltinSlashCommandResult } from "./command-types";
import { useCallback } from "react";
import { sendAgentCommand } from "@web/client/agent-client";
import type { SessionStatsInfo } from "@pi-web-desktop/contracts/sessions";
import { formatSessionSummary } from "@web/sessions/history/session-stats-format";
import { bareMcpOpensSettings } from "@pi-web-desktop/contracts/mcp-command";
import { copyText } from "@web/platform/clipboard";
import type { SessionScope, LastAssistantTextResponse, AgentStateResponse } from "../session-types";
import type { useHistoryState } from "../history/useHistoryState";
import type { useRunState } from "../lifecycle/useRunState";
import type { useSessionBindings } from "../lifecycle/useSessionBindings";
import type { useModelBindings } from "../lifecycle/useModelBindings";
import type { useSessionContext } from "../history/useSessionContext";
import type { useSessionHistory } from "../history/useSessionHistory";
import type { useNewSession } from "../lifecycle/useNewSession";
import type { useSlashCommands } from "./useSlashCommands";
import type { useSendRecovery } from "../recovery/useSendRecovery";
import type { useSessionReconciliation } from "../stream/useSessionReconciliation";
import type { useHistoryNavigation } from "../history/useHistoryNavigation";

export function useBuiltinCommands({
  scope, records, run, bindings, selection, usage, reads, creation, slash, recovery, reconciliation,
  navigation,
}: {
  scope: SessionScope;
  records: ReturnType<typeof useHistoryState>;
  run: ReturnType<typeof useRunState>;
  bindings: ReturnType<typeof useSessionBindings>;
  selection: ReturnType<typeof useModelBindings>;
  usage: ReturnType<typeof useSessionContext>;
  reads: ReturnType<typeof useSessionHistory>;
  creation: ReturnType<typeof useNewSession>;
  slash: ReturnType<typeof useSlashCommands>;
  recovery: ReturnType<typeof useSendRecovery>;
  reconciliation: ReturnType<typeof useSessionReconciliation>;
  navigation: ReturnType<typeof useHistoryNavigation>;
}) {
  const { onSessionForked, onSessionStatsPanelOpen, onOpenSettings } = scope;
  const { activeLeafId } = records;
  const { isCompacting, addNotice, setSessionStatsOverride } = run;
  const { sessionIdRef, agentRunningRef, bashRunningRef } = bindings;
  const { loadModels, entryIdsRef } = selection;
  const { sessionStats } = usage;
  const { loadSession, loadTools } = reads;
  const { promoteNewSession, ensureNewSession } = creation;
  const { loadSlashCommands, slashCommandsForMcp } = slash;
  const { translate } = recovery;
  const { appendedLeafRef } = reconciliation;
  const { handleCompact, startSideChat } = navigation;

  const handleBuiltinSlashCommand = useCallback(async (text: string): Promise<BuiltinSlashCommandResult> => {
    if (!text.startsWith("/")) return { handled: false };
    const match = text.match(/^\/([^\s]+)(?:\s+([\s\S]*))?$/);
    if (!match) return { handled: false };

    const [, commandName, rawArgs = ""] = match;
    const args = rawArgs.trim();
    const sid = sessionIdRef.current ?? await ensureNewSession();
    const complete = (result: BuiltinSlashCommandResult): BuiltinSlashCommandResult => {
      if (!result.handled) return result;
      if (result.error) {
        addNotice({ type: "error", message: result.error });
      } else if (!result.action) {
        // A command that opens a panel says nothing: the panel is the answer.
        addNotice({ type: "success", message: result.message ?? "Command completed" });
      }
      return result;
    };

    try {
      switch (commandName) {
        case "compact": {
          if (!sid || isCompacting) return complete({ handled: true, error: "No active session to compact" });
          // Detached on purpose. This must resolve now: runBuiltinCommand holds
          // the composer's fieldset disabled until the command resolves, and the
          // compact POST blocks for the whole compaction, which read as an input
          // box that stopped taking text until the session was switched away and
          // back. The compaction reports itself (Compacting status, Stop
          // compaction, result banner, error), so no completion notice here.
          // A failed compaction gives its instructions back, as the awaited command
          // left them in the composer.
          void handleCompact(args || undefined).then((compacted) => {
            if (!compacted && args) scope.chatInputRef?.current?.prependText(`/compact ${args}`);
          });
          return complete({ handled: true, action: "compact" });
        }

        case "auto-compact": {
          if (!sid) return complete({ handled: true, error: "No active session" });
          // Read the live wrapper (this POST starts it if idle) so the toggle
          // follows settings.json, not the React default of `true`.
          const liveState = await sendAgentCommand<AgentStateResponse>(sid, { type: "get_state" });
          const nextEnabled = !(liveState?.autoCompactionEnabled ?? true);
          await sendAgentCommand(sid, {
            type: "set_auto_compaction",
            enabled: nextEnabled,
          });

          return complete({
            handled: true,
            message: nextEnabled
              ? "Auto-compaction enabled"
              : "Auto-compaction disabled",
          });
        }

        case "reload": {
          if (!sid) return complete({ handled: true, error: "No active session to reload" });
          await sendAgentCommand(sid, { type: "reload" });
          await Promise.all([
            loadSession(sid, false, true),
            loadTools(sid),
            loadSlashCommands(),
            loadModels(),
          ]);
          return complete({ handled: true, message: "Reloaded session resources" });
        }

        case "name": {
          if (!sid) return complete({ handled: true, error: "No active session to name" });
          if (!args) return complete({ handled: true, error: "Usage: /name <name>" });
          await sendAgentCommand(sid, { type: "set_session_name", name: args });
          if ((await loadSession(sid)).status === "loaded") promoteNewSession();
          return complete({ handled: true, message: `Session renamed to ${args}` });
        }

        case "session": {
          if (!sid) return complete({ handled: true, error: "No active session" });
          if (!onSessionStatsPanelOpen) return complete({ handled: true, message: formatSessionSummary(sessionStats, translate) });
          const stats = await sendAgentCommand<SessionStatsInfo>(sid, { type: "get_session_stats" });
          if (stats) {
            setSessionStatsOverride(stats);
          }
          onSessionStatsPanelOpen();
          return complete({ handled: true, action: "openSessionStats" });
        }

        case "mcp": {
          // Only a bare /mcp, and only when pi's built-in MCP extension owns it or
          // nothing does (packages/contracts/src/mcp-command.ts): another extension's /mcp is sent as
          // before, and so is every subcommand, since `/mcp login`, `logout` and
          // `reconnect` act on this session's own connections. Returning before
          // onSend leaves no "/mcp" bubble and no sidebar row for a new chat; a
          // streaming run is not touched.
          if (args || !onOpenSettings) return { handled: false };
          const commands = await slashCommandsForMcp();
          if (!commands || !bareMcpOpensSettings(commands)) return { handled: false };
          onOpenSettings("mcp");
          return complete({ handled: true, action: "openSettings" });
        }

        case "copy": {
          if (!sid) return complete({ handled: true, error: "No active session" });
          const data = await sendAgentCommand<LastAssistantTextResponse>(sid, { type: "get_last_assistant_text" });
          const textToCopy = data?.text ?? "";
          if (!textToCopy) return complete({ handled: true, error: "No assistant message to copy" });
          // copyText falls back to execCommand where navigator.clipboard is
          // missing: a page served over plain HTTP from a LAN address.
          await copyText(textToCopy);
          return complete({ handled: true, message: "Copied last assistant message" });
        }

        case "clone": {
          if (!sid) return complete({ handled: true, error: "No active session to clone" });
          if (agentRunningRef.current || bashRunningRef.current) {
            return complete({ handled: true, error: "Cannot clone while the session is running" });
          }
          const appended = appendedLeafRef.current;
          const result = await sendAgentCommand<{ cancelled?: boolean; byExtension?: boolean; newSessionId?: string }>(sid, {
            type: "clone",
            leafId: appended?.base === activeLeafId && appended.lastEntryId === entryIdsRef.current.at(-1)
              ? appended.leafId
              : activeLeafId,
          });
          // A `session_before_fork` handler said no: as pi's /clone, nothing more is said
          // (the handler tells why, if it wants to).
          if (result?.cancelled && result.byExtension) return { handled: true };
          if (result?.cancelled || !result?.newSessionId) {
            return complete({ handled: true, error: "Cannot clone an empty or unsaved session" });
          }
          const completed = complete({ handled: true, message: "Cloned current session branch" });
          onSessionForked?.(result.newSessionId);
          return completed;
        }

        case "side": {
          const error = await startSideChat(args || null);
          return complete(error ? { handled: true, error } : { handled: true, action: "openSideChat" });
        }

        default:
          return { handled: false };
      }
    } catch (e) {
      return complete({ handled: true, error: e instanceof Error ? e.message : String(e) });
    }
  }, [activeLeafId, addNotice, ensureNewSession, handleCompact, isCompacting, loadModels, loadSession, loadSlashCommands, loadTools, promoteNewSession, onOpenSettings, onSessionForked, onSessionStatsPanelOpen, scope.chatInputRef, sessionStats, slashCommandsForMcp, startSideChat, translate, agentRunningRef, appendedLeafRef, bashRunningRef, entryIdsRef, sessionIdRef, setSessionStatsOverride]);

  return { handleBuiltinSlashCommand };
}

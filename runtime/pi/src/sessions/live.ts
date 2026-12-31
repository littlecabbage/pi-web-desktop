import { existsSync } from "node:fs";
import type { SessionEntry, SessionManager, SessionMessageEntry } from "@earendil-works/pi-coding-agent";
import type { SessionInfo } from "@pi-web-desktop/contracts/sessions";
import { isBlankUserMessage } from "@pi-web-desktop/contracts/turns";
import { readSideRelation } from "./side.ts";

interface LiveSession {
  readonly sessionId: string;
  readonly sessionFile: string;
  readonly cwd: string;
  readonly inner?: { sessionManager: Pick<SessionManager, "getHeader" | "getEntries" | "getSessionFile" | "getSessionName"> };
  isAlive(): boolean;
  isRunning(): boolean;
}

type Subagent = Omit<Extract<SessionInfo["relation"], { kind: "subagent" }>, "kind">;
type ReadSubagent = (entries: readonly SessionEntry[], id: string, path: string) => Subagent | null;

export function sessionFamily(entries: readonly SessionEntry[], id: string, path: string, readSubagent: ReadSubagent) {
  const run = readSubagent(entries, id, path);
  if (run) {
    const { parentSessionId, profile, description, status } = run;
    return { kind: "subagent" as const, parentSessionId, profile, description, status };
  }
  const side = readSideRelation(entries);
  return side && { kind: "side" as const, ...side };
}

export function runtimeMessageText(entry: SessionMessageEntry): string {
  // A `!` command and the summaries pi keeps as entries of their own carry no message text.
  if (!("content" in entry.message)) return "";
  const content = entry.message.content;
  if (typeof content === "string") return content;
  return content
    .map((block) => block.type === "text" ? block.text : "")
    .filter(Boolean)
    .join(" ");
}

function runtimeMessageActivityMs(entry: SessionMessageEntry): number | undefined {
  if (entry.message.role !== "user" && entry.message.role !== "assistant") return undefined;
  if (typeof entry.message.timestamp === "number") return entry.message.timestamp;
  const timestamp = new Date(entry.timestamp).getTime();
  return Number.isNaN(timestamp) ? undefined : timestamp;
}

/**
 * Return live sessions that should be visible in the session list. Pi delays
 * the first JSONL flush until an assistant message exists, so an accepted new
 * prompt must temporarily be described from its in-memory SessionManager.
 */
export function liveSessionInfos(
  active: Iterable<LiveSession>,
  readSubagent: ReadSubagent,
  catalogFirstMessage: (text: string) => string,
  options: { includeTransient?: boolean } = {},
): SessionInfo[] {
  const sessions: SessionInfo[] = [];
  for (const session of active) {
    if (typeof session.isAlive !== "function" || !session.isAlive()) continue;

    const manager = session.inner?.sessionManager;
    if (!manager) continue;
    const header = manager.getHeader();
    const entries = manager.getEntries();
    const messages = entries.filter((entry): entry is SessionMessageEntry => entry.type === "message");
    const firstUserMessage = messages.find((entry) => entry.message.role === "user" && !isBlankUserMessage(entry.message));
    const sessionFile = manager.getSessionFile() ?? session.sessionFile;
    const persisted = Boolean(sessionFile && existsSync(sessionFile));
    const relation = sessionFamily(entries, header?.id ?? session.sessionId, sessionFile ?? "", readSubagent);
    if (relation?.kind === "subagent" && session.isRunning()) relation.status = "running";

    // An ensure_session call creates an idle, empty runtime while the composer
    // loads commands. Do not leak it into history before a prompt is accepted.
    if (!persisted && !options.includeTransient && (!session.isRunning() || !firstUserMessage)) continue;

    const created = header?.timestamp
      ?? entries[0]?.timestamp
      ?? new Date().toISOString();
    const headerTimestamp = new Date(created).getTime();
    let lastActivityMs = Number.isNaN(headerTimestamp) ? Date.now() : headerTimestamp;
    for (const message of messages) {
      const activityMs = runtimeMessageActivityMs(message);
      if (activityMs !== undefined) lastActivityMs = Math.max(lastActivityMs, activityMs);
    }

    sessions.push({
      path: sessionFile ?? "",
      id: header?.id ?? session.sessionId,
      cwd: header?.cwd ?? session.cwd,
      name: manager.getSessionName(),
      created,
      modified: new Date(lastActivityMs).toISOString(),
      messageCount: messages.length,
      firstMessage: catalogFirstMessage(firstUserMessage ? runtimeMessageText(firstUserMessage) || "(no messages)" : "(no messages)"),
      ...(relation ? { parentSessionId: relation.parentSessionId, relation } : {}),
      transient: !persisted,
    });
  }
  return sessions;
}

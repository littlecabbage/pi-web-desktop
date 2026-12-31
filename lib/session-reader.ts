import {
  CURRENT_SESSION_VERSION,
  getAgentDir,
} from "@earendil-works/pi-coding-agent";
import { closeSync, type Dirent, fstatSync, openSync, readSync } from "fs";
import { open, readdir } from "fs/promises";
import { isAbsolute, join, normalize as normalizePath, relative, resolve as resolvePath, sep } from "path";
import type { AgentMessage, SessionEntry, SessionHeader, SessionInfo, SessionContext, SourceImageContent } from "./types";
import { normalizeToolCalls } from "./normalize";
import { withoutMessageSignatures } from "./message-signatures";
import { withoutRepeatedToolDetails } from "./tool-result-display";
import { getThinkingPreview, type TurnAnchorMessage } from "./message-display";
import { historyPage, sliceActiveBranch } from "@pi-web-desktop/core/sessions/history";
import { createSessionCatalog } from "@pi-web-desktop/core/sessions/catalog";
import { sessionFamily } from "@pi-web-desktop/pi-runtime/sessions/live";
import { openSessionManager, sessionFileStats, SM_CACHE_LIMITS } from "@pi-web-desktop/pi-runtime/sessions/manager";
import { sessionPathKey } from "./session-path";
import { skillExpansionToCommand } from "./slash-display";
import { sessionReferencesAsMentions } from "./session-reference-block";
import { MAX_TOOL_RESULT_IMAGE_BYTES, TOOL_RESULT_IMAGE_MIMES } from "./tool-result-images";
import { resolveProject } from "./worktree";
import { readSubagentParentSessionId, readSubagentRun, SUBAGENT_META_TYPE } from "./subagents";
import { readSideRelation } from "@pi-web-desktop/pi-runtime/sessions/side";
import { checkSessionMembership, listSessionsIncremental } from "./session-list-scanner";
import { SESSION_ID_PATTERN } from "./session-ui-state-shared";
import { isRecord } from "./is-record";
import { base64DecodedBytes } from "./image-content";

export { getAgentDir };
export { branchHolds, sliceActiveBranch } from "@pi-web-desktop/core/sessions/history";
export { invalidateSessionManagerCache, openSessionManager, SM_CACHE_LIMITS } from "@pi-web-desktop/pi-runtime/sessions/manager";
export { mergeSessionLists } from "@pi-web-desktop/core/sessions/catalog";

const SESSION_HEADER_MAX_BYTES = 64 * 1024;
const SESSION_RELATION_MAX_BYTES = 256 * 1024;
const SESSION_RELATION_MAX_LINES = 2;
const SESSION_RESULT_MAX_BYTES = 256 * 1024;
// Bounded probe for the newest entry id; never reads a whole session file.
const SESSION_TAIL_PROBE_MAX_BYTES = 64 * 1024;

function readBoundedLines(filePath: string, maxBytes: number, maxLines: number): string[] {
  const fd = openSync(filePath, "r");
  try {
    const chunks: Buffer[] = [];
    let position = 0;
    let newlineCount = 0;
    let reachedEof = false;

    while (position < maxBytes && newlineCount < maxLines) {
      const buffer = Buffer.allocUnsafe(Math.min(4096, maxBytes - position));
      const bytesRead = readSync(fd, buffer, 0, buffer.length, position);
      if (bytesRead === 0) {
        reachedEof = true;
        break;
      }
      position += bytesRead;
      const data = buffer.subarray(0, bytesRead);
      let end = data.length;
      for (let index = 0; index < data.length; index += 1) {
        if (data[index] !== 0x0a) continue;
        newlineCount += 1;
        if (newlineCount === maxLines) {
          end = index + 1;
          break;
        }
      }
      chunks.push(data.subarray(0, end));
    }

    const source = Buffer.concat(chunks).toString("utf8");
    const lines = source.split("\n");
    if (!reachedEof && !source.endsWith("\n")) lines.pop();
    if (lines.at(-1) === "") lines.pop();
    return lines.map((line) => line.endsWith("\r") ? line.slice(0, -1) : line);
  } finally {
    closeSync(fd);
  }
}

function readBoundedTailLines(filePath: string, maxBytes: number): string[] {
  const fd = openSync(filePath, "r");
  try {
    const fileSize = fstatSync(fd).size;
    const start = Math.max(0, fileSize - maxBytes);
    const buffer = Buffer.allocUnsafe(fileSize - start);
    const bytesRead = readSync(fd, buffer, 0, buffer.length, start);
    if (bytesRead === 0) return [];

    const lines = buffer.subarray(0, bytesRead).toString("utf8").split("\n");
    if (start > 0) {
      const previousByte = Buffer.allocUnsafe(1);
      readSync(fd, previousByte, 0, 1, start - 1);
      if (previousByte[0] !== 0x0a) lines.shift();
    }
    if (lines.at(-1) === "") lines.pop();
    return lines.map((line) => line.endsWith("\r") ? line.slice(0, -1) : line);
  } finally {
    closeSync(fd);
  }
}

function parseSessionEntries(lines: readonly string[]): SessionEntry[] {
  return lines.flatMap((line) => {
    try {
      const entry = JSON.parse(line) as SessionEntry;
      return [entry];
    } catch {
      return [];
    }
  });
}

/**
 * Entry id carried by one serialized JSONL line, or undefined when the line is
 * the session header, malformed, or a torn trailing write mid-append.
 *
 * The header carries the session id rather than an entry id, and the SDK's entry
 * index excludes it — treating it as an entry would evict a fresh wrapper.
 */
function readEntryId(line: string): string | undefined {
  try {
    const entry = JSON.parse(line) as { type?: unknown; id?: unknown };
    if (entry.type === "session") return undefined;
    return typeof entry.id === "string" && entry.id ? entry.id : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Newest entry id recorded on disk, read from a bounded tail so large sessions
 * stay cheap. Undefined when the file is absent (a wrapper that has not flushed
 * its first message yet) or unreadable.
 *
 * Used only on ?force=1 session reads (mount / page refresh). An id the
 * in-memory wrapper never saw means another pi process appended to the file.
 */
export function readLatestSessionEntryId(filePath: string | undefined): string | undefined {
  if (!filePath) return undefined;
  let lines: string[];
  try {
    lines = readBoundedTailLines(filePath, SESSION_TAIL_PROBE_MAX_BYTES);
  } catch {
    return undefined;
  }
  // Walk backwards so a torn trailing line falls back to the previous entry.
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const entryId = readEntryId(lines[index]);
    if (entryId) return entryId;
  }
  return undefined;
}

function readSessionRelationEntries(filePath: string): SessionEntry[] {
  const prefixEntries = parseSessionEntries(
    readBoundedLines(filePath, SESSION_RELATION_MAX_BYTES, SESSION_RELATION_MAX_LINES).slice(1),
  );
  const isSubagent = prefixEntries.some((entry) => (
    entry.type === "custom" && entry.customType === SUBAGENT_META_TYPE
  ));
  if (!isSubagent) return prefixEntries;

  return [
    ...prefixEntries,
    ...parseSessionEntries(readBoundedTailLines(filePath, SESSION_RESULT_MAX_BYTES)),
  ];
}

/**
 * A session file's header, and the session it hangs under when it is a subagent's or a side
 * chat's. Reads two lines, not the file: pi-web writes the entry that names the parent right after
 * the header. A subagent's holds its prompt too, so that line is read whole however long it is.
 */
export function readSessionHead(filePath: string): { header: SessionHeader; familyParentId: string | null } | null {
  const [header, ...entries] = parseSessionEntries(
    readBoundedLines(filePath, Number.POSITIVE_INFINITY, SESSION_RELATION_MAX_LINES),
  ) as [SessionHeader | undefined, ...SessionEntry[]];
  if (header?.type !== "session" || typeof header.id !== "string") return null;
  const familyParentId = readSubagentParentSessionId(entries) ?? readSideRelation(entries)?.parentSessionId ?? null;
  return { header, familyParentId };
}

/**
 * The list's first message is for the row title and the subagent filter, never
 * the whole prompt: a pasted document or an expanded skill made one row 300 KB
 * and the list several MB, fetched again by every open tab after each run. A
 * skill expansion goes as the /skill: command its row shows, a quoted session
 * (`#` reference) as `#title` in place of its transcript; any other text is cut
 * to CATALOG_FIRST_MESSAGE_MAX code units, never splitting a surrogate pair.
 */
const CATALOG_FIRST_MESSAGE_MAX = 500;

export function catalogFirstMessage(text: string): string {
  const display = skillExpansionToCommand(text) ?? sessionReferencesAsMentions(text);
  if (display.length <= CATALOG_FIRST_MESSAGE_MAX) return display;
  const last = display.charCodeAt(CATALOG_FIRST_MESSAGE_MAX - 1);
  return display.slice(0, last >= 0xd800 && last <= 0xdbff ? CATALOG_FIRST_MESSAGE_MAX - 1 : CATALOG_FIRST_MESSAGE_MAX);
}

export const sessionCatalog = createSessionCatalog(globalThis, {
  scan: (options) => listSessionsIncremental(options),
  watchMembership: (onChange) => { void checkSessionMembership(defaultSessionsDir(), onChange); },
  resolveProject,
  rememberPath: cacheSessionPath,
  firstMessage: catalogFirstMessage,
  readFamily: (id, path) => sessionFamily(readSessionRelationEntries(path), id, path, readSubagentRun),
});

export const {
  attachSessionProjectInfo, readSessionInfo, listAllSessions, listSessionSummaries,
  invalidateSessionListCache, getSessionListVersion,
} = sessionCatalog;

// ============================================================================
// Session path caches, stored in globalThis for hot-reload safety.
// ============================================================================
declare global {
  var __piSessionPathCache: Map<string, string> | undefined;
  var __piPathToSessionIdCache: Map<string, string> | undefined;
  var __piSessionListPromise: Promise<SessionInfo[]> | undefined;
  var __piSessionListPromiseGeneration: number | undefined;
  var __piSessionListGeneration: number | undefined;
  var __piSessionListCache: { data: SessionInfo[]; ts: number; generation: number } | undefined;
}

function defaultSessionsDir(): string {
  return join(getAgentDir(), "sessions");
}

function resolvePathWithinDefaultSessions(
  filePath: string,
  sessionsDir = resolvePath(defaultSessionsDir()),
): string | null {
  const candidatePath = resolvePath(filePath);
  const relativePath = relative(sessionsDir, candidatePath);
  return relativePath !== ""
    && relativePath !== ".."
    && !relativePath.startsWith(`..${sep}`)
    && !isAbsolute(relativePath)
    ? candidatePath
    : null;
}

async function findSessionPathById(sessionId: string): Promise<string | null> {
  // The filename is only a candidate hint; the bounded header check remains
  // authoritative so future layouts and malformed files use the full fallback.
  if (!SESSION_ID_PATTERN.test(sessionId)) return null;

  let projectDirs: Dirent[];
  const sessionsDir = resolvePath(defaultSessionsDir());
  try {
    projectDirs = await readdir(sessionsDir, { withFileTypes: true });
  } catch {
    return null;
  }

  const suffix = `_${sessionId}.jsonl`;
  let match: string | undefined;
  for (const projectDir of projectDirs) {
    if (!projectDir.isDirectory() && !projectDir.isSymbolicLink()) continue;
    const projectPath = resolvePathWithinDefaultSessions(
      join(sessionsDir, projectDir.name),
      sessionsDir,
    );
    if (!projectPath) continue;

    let files: string[];
    try {
      files = await readdir(projectPath);
    } catch {
      continue;
    }

    for (const file of files) {
      if (!file.endsWith(suffix)) continue;
      const candidate = resolvePathWithinDefaultSessions(
        join(projectPath, file),
        sessionsDir,
      );
      if (!candidate) continue;
      try {
        if (readSessionHeader(candidate)?.id !== sessionId) continue;
      } catch {
        continue;
      }
      // Do not choose between duplicate candidates; retain the existing
      // catalogue fallback for its current resolution semantics.
      if (match && match !== candidate) return null;
      match = candidate;
    }
  }

  return match ?? null;
}

function findSessionIdByPath(filePath: string): string | undefined {
  if (!filePath.endsWith(".jsonl")) return undefined;
  const candidate = resolvePathWithinDefaultSessions(filePath);
  if (!candidate) return undefined;
  try {
    const sessionId = readSessionHeader(candidate)?.id;
    if (!sessionId) return undefined;
    cacheSessionPath(sessionId, candidate);
    return sessionId;
  } catch {
    return undefined;
  }
}

function getPathCache(): Map<string, string> {
  if (!globalThis.__piSessionPathCache) globalThis.__piSessionPathCache = new Map();
  return globalThis.__piSessionPathCache;
}

function getPathToIdCache(): Map<string, string> {
  if (!globalThis.__piPathToSessionIdCache) globalThis.__piPathToSessionIdCache = new Map();
  return globalThis.__piPathToSessionIdCache;
}

export async function resolveSessionPath(sessionId: string): Promise<string | null> {
  const cached = getPathCache().get(sessionId);
  if (cached) return cached;

  const targetedPath = await findSessionPathById(sessionId);
  if (targetedPath) {
    cacheSessionPath(sessionId, targetedPath);
    return getPathCache().get(sessionId) ?? null;
  }

  // Unknown layouts, malformed candidates, and duplicate IDs retain the
  // existing authoritative catalogue scan instead of negative-caching a miss.
  await listAllSessions();
  return getPathCache().get(sessionId) ?? null;
}

export async function resolveSessionIdByPath(filePath: string): Promise<string | undefined> {
  const pathKey = sessionPathKey(filePath);
  const cached = getPathToIdCache().get(pathKey);
  if (cached) return cached;

  const targetedId = findSessionIdByPath(filePath);
  if (targetedId) return targetedId;

  await listAllSessions();
  return getPathToIdCache().get(pathKey);
}

export function cacheSessionPath(sessionId: string, filePath: string): void {
  const normalizedPath = normalizePath(filePath);
  const pathKey = sessionPathKey(normalizedPath);
  const pathCache = getPathCache();
  const reverseCache = getPathToIdCache();
  const previousPath = pathCache.get(sessionId);
  const previousPathKey = previousPath ? sessionPathKey(previousPath) : undefined;
  const previousSessionId = reverseCache.get(pathKey);
  const previousOwnerPath = previousSessionId ? pathCache.get(previousSessionId) : undefined;
  if (previousPathKey && previousPathKey !== pathKey && reverseCache.get(previousPathKey) === sessionId) {
    reverseCache.delete(previousPathKey);
  }
  if (
    previousSessionId &&
    previousSessionId !== sessionId &&
    previousOwnerPath &&
    sessionPathKey(previousOwnerPath) === pathKey
  ) {
    pathCache.delete(previousSessionId);
  }
  pathCache.set(sessionId, normalizedPath);
  reverseCache.set(pathKey, sessionId);
}

export function invalidateSessionPathCache(sessionId: string): void {
  const pathCache = getPathCache();
  const reverseCache = getPathToIdCache();
  const filePath = pathCache.get(sessionId);
  pathCache.delete(sessionId);
  const pathKey = filePath ? sessionPathKey(filePath) : undefined;
  if (pathKey && reverseCache.get(pathKey) === sessionId) {
    reverseCache.delete(pathKey);
  }
}

export function readSessionHeader(filePath: string): SessionHeader | null {
  const firstLine = readBoundedLines(filePath, SESSION_HEADER_MAX_BYTES, 1)[0]?.trimEnd();
  if (!firstLine) return null;
  try {
    const header = JSON.parse(firstLine) as SessionHeader;
    return header.type === "session" ? header : null;
  } catch {
    return null;
  }
}

export function getSessionEntries(filePath: string): SessionEntry[] {
  return openSessionManager(filePath).getEntries();
}

const SESSION_ENTRY_SCAN_CHUNK_BYTES = 1024 * 1024;

/**
 * One entry of a session file by id, for routes that answer from a single entry (a deferred
 * thinking block or tool-result image).
 *
 * A file the read-only cache can hold goes through it, as every other read does. A larger one
 * is never cached, so opening it again for each lazy image re-parsed the whole file into the heap
 * (#1812); it is scanned line by line instead and only a line that contains the id as a JSON
 * string is parsed. A legacy file (header version below pi's current one) still goes through
 * `SessionManager`, whose migration gives entries their ids and rewrites the file.
 */
export async function readSessionEntry(filePath: string, entryId: string): Promise<SessionEntry | undefined> {
  if (!entryId) return undefined;
  const stats = sessionFileStats(filePath);
  if (stats === null || stats.bytes <= SM_CACHE_LIMITS.maxFileBytes) {
    return openSessionManager(filePath).getEntry(entryId) as SessionEntry | undefined;
  }
  const header = readSessionHeader(filePath);
  if (!header || (header.version ?? 1) < CURRENT_SESSION_VERSION) {
    return openSessionManager(filePath).getEntry(entryId) as SessionEntry | undefined;
  }
  return scanSessionEntry(filePath, entryId);
}

async function scanSessionEntry(filePath: string, entryId: string): Promise<SessionEntry | undefined> {
  // pi writes each entry with JSON.stringify, so its id appears as exactly this literal. Other
  // lines may hold it too (a child's parentId, a label's targetId, text): the parse decides.
  const needle = Buffer.from(JSON.stringify(entryId));
  const handle = await open(filePath, "r");
  try {
    const chunk = Buffer.allocUnsafe(SESSION_ENTRY_SCAN_CHUNK_BYTES);
    // Copies of the current line's earlier pieces when it spans reads (the next read reuses `chunk`).
    let pending: Buffer[] = [];
    for (;;) {
      const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
      if (bytesRead === 0) break;
      const data = chunk.subarray(0, bytesRead);
      let lineStart = 0;
      for (let newline = data.indexOf(0x0a); newline !== -1; newline = data.indexOf(0x0a, lineStart)) {
        const entry = matchSessionEntryLine(pending, data.subarray(lineStart, newline), needle, entryId);
        if (entry) return entry;
        pending = [];
        lineStart = newline + 1;
      }
      if (lineStart < data.length) pending.push(Buffer.from(data.subarray(lineStart)));
    }
    return matchSessionEntryLine(pending, Buffer.alloc(0), needle, entryId);
  } finally {
    await handle.close();
  }
}

function matchSessionEntryLine(
  pending: readonly Buffer[],
  rest: Buffer,
  needle: Buffer,
  entryId: string,
): SessionEntry | undefined {
  const line = pending.length === 0 ? rest : Buffer.concat([...pending, rest]);
  if (line.indexOf(needle) === -1) return undefined;
  try {
    // Malformed lines are skipped, as pi's loader skips them.
    const entry: unknown = JSON.parse(line.toString("utf8"));
    return isRecord(entry) && entry.type !== "session" && entry.id === entryId
      ? entry as unknown as SessionEntry
      : undefined;
  } catch {
    return undefined;
  }
}

export function getLatestModelChange(entries: readonly SessionEntry[]): SessionContext["model"] {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (entry.type === "model_change") {
      return { provider: entry.provider, modelId: entry.modelId };
    }
  }
  return null;
}

export function getSessionSettings(entries: readonly SessionEntry[], leafId?: string | null): Pick<SessionContext, "thinkingLevel" | "model"> {
  if (leafId === null) return { thinkingLevel: "off", model: null };
  const branch = sliceActiveBranch(entries, leafId ?? null, entries.length);
  let thinkingLevel: string | undefined;
  let responseModel: SessionContext["model"] | undefined;

  for (let i = branch.length - 1; i >= 0 && (thinkingLevel === undefined || responseModel === undefined); i--) {
    const entry = branch[i];
    if (thinkingLevel === undefined && entry.type === "thinking_level_change") {
      thinkingLevel = entry.thinkingLevel;
    }
    if (responseModel === undefined && entry.type === "message" && entry.message.role === "assistant") {
      const message = entry.message as { provider?: unknown; model?: unknown };
      if (typeof message.provider === "string" && typeof message.model === "string") {
        responseModel = { provider: message.provider, modelId: message.model };
      }
    }
  }

  return {
    thinkingLevel: thinkingLevel ?? "off",
    model: getLatestModelChange(branch) ?? responseModel ?? null,
  };
}

export interface BuildSessionContextOptions {
  deferThinking?: boolean;
  deferToolResultImages?: boolean;
  deferUploads?: boolean;
  tail?: number;
  excludeLeaf?: boolean;
  /** An older entry on the branch the page must reach (a search hit): `tail` counts from it. */
  through?: string;
  /** Session id used to build lazy URLs for historical images. */
  sessionId?: string;
}

export function buildSessionContext(
  entries: readonly SessionEntry[],
  leafId?: string | null,
  options: BuildSessionContextOptions = {},
): SessionContext {
  return {
    ...historyPage(entries, leafId, options, turnAnchorShape, entry => entryToUiMessage(entry, options)),
    ...getSessionSettings(entries, leafId),
  };
}

/**
 * The fields of entryToUiMessage()'s result that getTurnAnchors() reads,
 * without converting the entry's body.
 */
function turnAnchorShape(entry: SessionEntry): TurnAnchorMessage | null {
  switch (entry.type) {
    case "message":
      return entry.message.role === "system" ? null : entry.message as AgentMessage;
    case "compaction":
      return { role: "custom", customType: "compaction", display: true };
    case "branch_summary":
      return entry.summary ? { role: "user" } : null;
    case "custom_message":
      return { role: "custom", customType: entry.customType, display: entry.display };
    default:
      return null;
  }
}

function parseEntryTimestamp(timestamp: string): number | undefined {
  const parsed = Date.parse(timestamp);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function base64ImageInfo(block: unknown): { bytes: number; mime?: string } | null {
  if (!isRecord(block) || block.type !== "image") return null;

  let data: string | undefined;
  let mime: string | undefined;
  if (typeof block.data === "string") {
    data = block.data;
    mime = typeof block.mimeType === "string" ? block.mimeType : undefined;
  } else if (isRecord(block.source) && block.source.type === "base64" && typeof block.source.data === "string") {
    data = block.source.data;
    mime = typeof block.source.media_type === "string" ? block.source.media_type : undefined;
  }
  if (!data) return null;

  return { bytes: base64DecodedBytes(data), mime };
}

function deferHistoryImages(
  message: AgentMessage,
  sessionId: string | undefined,
  entryId: string,
): AgentMessage {
  if (message.role !== "toolResult" && message.role !== "user") return message;
  if (typeof message.content === "string") return message;
  const endpoint = message.role === "user" ? "user-image" : "tool-result-image";

  let omitted = 0;
  let bytes = 0;
  const mimes = new Set<string>();
  const content = message.content.flatMap((block, blockIndex) => {
    const image = base64ImageInfo(block);
    if (!image) return [block];

    // The original block index must match the raw entry, including its text blocks.
    if (
      sessionId &&
      image.mime &&
      TOOL_RESULT_IMAGE_MIMES.has(image.mime) &&
      image.bytes > 0 &&
      image.bytes <= MAX_TOOL_RESULT_IMAGE_BYTES
    ) {
      const source: SourceImageContent["source"] = {
        type: "url",
        media_type: image.mime,
        ...(message.role === "user" ? { uploadBytes: image.bytes } : {}),
        url: `/api/sessions/${encodeURIComponent(sessionId)}/entries/${encodeURIComponent(entryId)}/${endpoint}?blockIndex=${blockIndex}`,
      };
      return [{ type: "image", source } satisfies SourceImageContent];
    }

    if (message.role === "user") return [block];
    // Retain the old bounded fallback for callers that do not have a session id.
    omitted += 1;
    bytes += image.bytes;
    if (image.mime) mimes.add(image.mime);
    return [];
  });
  if (omitted === 0) return { ...message, content };

  const mimeText = mimes.size > 0 ? `: ${[...mimes].join(", ")}` : "";
  content.push({
    type: "text",
    text: `[${omitted} tool result image${omitted === 1 ? "" : "s"} omitted from initial history payload${mimeText}, ~${bytes} bytes]`,
  });
  return { ...message, content };
}

// Convert a session entry on the active branch into a UI message.
// Returns null for entries that do not map to chat history (metadata, non-message types).
function entryToUiMessage(
  entry: SessionEntry,
  options: BuildSessionContextOptions,
): AgentMessage | null {
  // Supported message roles: user, assistant, toolResult, bashExecution.
  // bashExecution messages enter the case "message" branch (entry.type === "message").
  // The early return at line below ("!options.deferThinking || message.role !== "assistant"")
  // passes non-assistant messages — including bashExecution — through unchanged.
  // normalizeToolCalls is a secondary guard (returns non-assistant messages as-is).
  switch (entry.type) {
    case "message": {
      // Transcript system messages carry the prompt and tool loadout (Pi >= 0.86).
      // They are provider input, not conversation, so they never render.
      if (entry.message.role === "system") return null;
      // pi stores summaries as entries of their own (below); `appendMessage()` takes no summary message.
      if (entry.message.role === "branchSummary" || entry.message.role === "compactionSummary") return null;
      const displayMessage = withoutRepeatedToolDetails(withoutMessageSignatures(entry.message));
      let message = normalizeToolCalls(displayMessage);
      if ((message.role === "user" && options.deferUploads) ||
          (message.role === "toolResult" && options.deferToolResultImages)) {
        message = deferHistoryImages(message, options.sessionId, entry.id);
      }
      const legacyContent = message.role === "assistant" ? (message as { content: unknown }).content : undefined;
      if (typeof legacyContent === "string") {
        message = { ...message, content: [{ type: "text", text: legacyContent }] } as AgentMessage;
      }
      if (!options.deferThinking || message.role !== "assistant") return message;
      const content = message.content;
      return {
        ...message,
        content: content.map((block) => (
          block.type === "thinking" && block.thinking.trim() !== ""
            ? { ...block, thinking: getThinkingPreview(block.thinking), deferred: true }
            : block
        )),
      };
    }
    case "compaction":
      return {
        role: "custom",
        customType: "compaction",
        content: entry.summary,
        display: true,
        details: {
          tokensBefore: entry.tokensBefore,
          firstKeptEntryId: entry.firstKeptEntryId,
        },
        timestamp: parseEntryTimestamp(entry.timestamp),
      };
    case "branch_summary":
      if (!entry.summary) return null;
      return {
        role: "user",
        content: `*The conversation briefly explored another branch and returned with this summary:*\n\n${entry.summary}`,
        timestamp: parseEntryTimestamp(entry.timestamp),
      };
    case "custom_message":
      return {
        role: "custom",
        customType: entry.customType,
        content: entry.content,
        display: entry.display,
        details: entry.details,
        timestamp: parseEntryTimestamp(entry.timestamp),
      };
    default:
      return null;
  }
}

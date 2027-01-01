import { MCP_SESSION_STATE_KEYS } from "@web/sessions/stream/mcp-status";
import type {
  McpAvailability,
  McpConfigFileInfo,
  McpConfigFileProblem,
  McpProjectInfo,
  McpResponse,
  McpScope,
  McpServerInfo,
  McpServerStatus,
  McpSessionState,
  McpSessionStatus,
} from "@pi-web-desktop/contracts/api-types";
import type { MessageKey } from "@pi-web-desktop/i18n/types";

// Pure helpers for Settings › MCP (apps/web/src/settings/mcp/McpConfig.tsx): what each row
// shows, how the groups are built, and how the overview is loaded. Client-safe:
// types and fetch only. Every state here is derived from the files GET /api/mcp
// read, refined by a server's last known status (`status`, from a Test or an
// open session) where the file lets it connect.

/** The sidebar selection of the Code mode row; a server's key always holds a NUL. */
export const MCP_CODEMODE_SELECTION = "codemode";

/** A server's sidebar selection: its scope and name, which are unique within one listing. */
export function mcpServerKey(server: Pick<McpServerInfo, "scope" | "name">): string {
  return `${server.scope}\0${server.name}`;
}

/**
 * What a row says about an entry, most important first. From the file: an
 * entry pi refuses, one Pi Web refuses because it references PI_WEB_PASSWORD,
 * one turned off in the file, a project entry of a project whose servers may
 * not be read, a global entry the trusted project's entry of the same name
 * replaces or overrides, and MCP being off on this server. Only an entry the file lets
 * connect then shows its last known status (`mcpStatusRowState()`), from the
 * last Test of the entry as the file holds it now or from what an open
 * session reported since: `connected`, `needs-auth`, `failed`, and from a
 * session also `connecting`, `disconnected` (a connection that was ready
 * dropped) and `conflict` (another extension holds the name). `on` means only
 * that a session would connect it; nothing says whether one did.
 */
export type McpServerRowState =
  | "invalid"
  | "web-password"
  | "disabled"
  | "not-trusted"
  | "replaced"
  | "overridden"
  | "mcp-off"
  | "connected"
  | "needs-auth"
  | "failed"
  | "connecting"
  | "disconnected"
  | "conflict"
  | "on";

export const MCP_SERVER_ROW_STATES: readonly McpServerRowState[] = [
  "invalid",
  "web-password",
  "disabled",
  "not-trusted",
  "replaced",
  "overridden",
  "mcp-off",
  "connected",
  "needs-auth",
  "failed",
  "connecting",
  "disconnected",
  "conflict",
  "on",
];

export interface McpRowContext {
  /** MCP is available on this Pi Web server (not turned off by the operator or a setting). */
  mcpAvailable: boolean;
  /** A session may read the project's `.pi/mcp.json` (see `mcpProjectServersLoad()`). */
  projectServersLoad: boolean;
}

/**
 * Whether sessions read the project's `.pi/mcp.json`: only while a decision,
 * exact or inherited, trusts the folder, as the MCP host's
 * `mayReadProjectConfigNow()` decides on every prompt. Not `trust.trusted`,
 * which is true for a folder that requires no trust (without a saved
 * `false`); that folder has no
 * `.pi/mcp.json`, and one that appeared after the status was read is not read
 * without a decision. An unreadable trust store counts as untrusted.
 */
export function mcpProjectServersLoad(project: McpProjectInfo | undefined): boolean {
  return project?.trust?.decision === true;
}

export function mcpRowContext(data: Pick<McpResponse, "mcp" | "project">): McpRowContext {
  return { mcpAvailable: data.mcp.available, projectServersLoad: mcpProjectServersLoad(data.project) };
}

/**
 * The row state a last known status gives an entry the file lets connect. Two
 * session reports say nothing about now, so the entry reads `on` and its
 * Status row says what that session saw: a connection the session closed
 * since (it went idle or ended), and a project the session found untrusted,
 * an older trust than the listing, which says sessions read the project now.
 */
export function mcpStatusRowState(status: McpServerStatus): McpServerRowState {
  if (status.origin === "test") return status.state;
  return status.closedAt !== undefined || status.state === "not-trusted" ? "on" : status.state;
}

export function mcpServerRowState(server: McpServerInfo, context: McpRowContext): McpServerRowState {
  if (server.invalidError !== undefined) return "invalid";
  if (server.webPasswordField) return "web-password";
  if (!server.enabled) return "disabled";
  if (server.scope === "project" && !context.projectServersLoad) return "not-trusted";
  // The project's entry replaces this one, or its override changes it, only where it is read.
  if (server.scope === "global" && server.shadowedByProject && context.projectServersLoad) return "replaced";
  if (server.scope === "global" && server.overriddenByProject && context.projectServersLoad) return "overridden";
  if (!context.mcpAvailable) return "mcp-off";
  return server.status ? mcpStatusRowState(server.status) : "on";
}

/** The full state text, for the row's accessible name and the detail pane. */
export const MCP_ROW_STATE_LABEL_KEYS: Record<McpServerRowState, MessageKey> = {
  invalid: "mcp.state.invalid",
  "web-password": "mcp.state.web-password",
  disabled: "mcp.state.disabled",
  "not-trusted": "mcp.state.not-trusted",
  replaced: "mcp.state.replaced",
  overridden: "mcp.state.overridden",
  "mcp-off": "mcp.state.mcp-off",
  connected: "mcp.state.connected",
  "needs-auth": "mcp.state.needs-auth",
  failed: "mcp.state.failed",
  connecting: "mcp.state.connecting",
  disconnected: "mcp.state.disconnected",
  conflict: "mcp.state.conflict",
  on: "mcp.state.on",
};

/** The labels that say where a state was seen, for a state an open session reported rather than a test. */
export const MCP_SESSION_ROW_STATE_LABEL_KEYS: Partial<Record<McpServerRowState, MessageKey>> = {
  connected: "mcp.state.session.connected",
  failed: "mcp.state.session.failed",
};

/** A row's full state text: in a session's words when an open session reported it. */
export function mcpRowStateLabelKey(state: McpServerRowState, status: McpServerStatus | undefined): MessageKey {
  return (status?.origin === "session" ? MCP_SESSION_ROW_STATE_LABEL_KEYS[state] : undefined) ?? MCP_ROW_STATE_LABEL_KEYS[state];
}

/**
 * The sentence after a server's status lines in its pane, only where neither
 * the state's label nor those lines say it: what happens next for a dropped
 * connection, what to do about a taken name. None for `invalid` and
 * `web-password`, which the pane words with the reason itself, none for
 * `connected`, `needs-auth`, `failed` and `connecting`, whose status lines say
 * where and when they were seen, and none for the states that say why the
 * entry does not connect in their label (`disabled`, `not-trusted`,
 * `replaced`, `overridden`, `mcp-off`; MCP off is also said above the list).
 */
export const MCP_ROW_STATE_DETAIL_KEYS: Partial<Record<McpServerRowState, MessageKey>> = {
  disconnected: "mcp.stateDetail.disconnected",
  conflict: "mcp.stateDetail.conflict",
};

export function mcpRowStateDetailKey(state: McpServerRowState): MessageKey | undefined {
  return MCP_ROW_STATE_DETAIL_KEYS[state];
}

/**
 * The short text a row shows beside the name, so a state is never told by the
 * dot's color alone. None for `on` and `connected`, which need nothing done,
 * and none for `mcp-off`, which the banner above the list says once for every
 * row.
 */
export const MCP_ROW_STATE_BADGE_KEYS: Partial<Record<McpServerRowState, MessageKey>> = {
  invalid: "mcp.stateShort.invalid",
  "web-password": "mcp.stateShort.web-password",
  disabled: "mcp.stateShort.disabled",
  "not-trusted": "mcp.stateShort.not-trusted",
  replaced: "mcp.stateShort.replaced",
  overridden: "mcp.stateShort.overridden",
  "needs-auth": "mcp.stateShort.needs-auth",
  failed: "mcp.stateShort.failed",
  connecting: "mcp.stateShort.connecting",
  disconnected: "mcp.stateShort.disconnected",
  conflict: "mcp.stateShort.conflict",
};

export type McpStateTone = "on" | "off" | "warning" | "error";

/** How a state is colored: the dot, and the state text in the detail pane. */
export function mcpRowStateTone(state: McpServerRowState): McpStateTone {
  if (state === "on" || state === "connected") return "on";
  if (state === "invalid" || state === "web-password" || state === "failed" || state === "conflict") return "error";
  if (state === "not-trusted" || state === "needs-auth" || state === "disconnected") return "warning";
  return "off";
}

/** `ConfigStatusDot` props for a tone: the accent for on, dim for off, else a warning or error color. */
export function mcpStatusDot(tone: McpStateTone): { active?: boolean; color?: string } {
  if (tone === "on") return { active: true };
  if (tone === "off") return { active: false };
  return { color: tone === "error" ? "var(--danger)" : "var(--warning)" };
}

/** When a status was written: a test's end, or a session's report, or its closing of that connection. */
export function mcpStatusTime(status: McpServerStatus): number {
  return status.origin === "test" ? status.testedAt : status.closedAt ?? status.updatedAt;
}

/**
 * A status's time in the Status row: the time of day, with the date when
 * it was not today. Records last as long as the server process, and a session
 * that connected a server yesterday must not read like one that did a minute ago.
 */
export function mcpStatusTimeText(time: number, locale: string, now: number = Date.now()): string {
  const date = new Date(time);
  const today = new Date(now);
  const sameDay = date.getFullYear() === today.getFullYear()
    && date.getMonth() === today.getMonth()
    && date.getDate() === today.getDate();
  return sameDay
    ? date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}

/** The sentence after it: which session (by its folder) saw what, and when. */
export const MCP_SESSION_SUMMARY_KEYS: Record<McpSessionState, MessageKey> = {
  connecting: "mcp.session.summary.connecting",
  connected: "mcp.session.summary.connected",
  "needs-auth": "mcp.session.summary.needs-auth",
  failed: "mcp.session.summary.failed",
  disconnected: "mcp.session.summary.disconnected",
  conflict: "mcp.session.summary.conflict",
  "not-trusted": "mcp.session.summary.not-trusted",
};

const SESSION_STATE_TONES: Record<McpSessionState, McpStateTone> = {
  connecting: "off",
  connected: "on",
  "needs-auth": "warning",
  failed: "error",
  disconnected: "warning",
  conflict: "error",
  "not-trusted": "warning",
};

/** The state line of a session's report: its word and tone; a connection the session closed since is neutral. */
export function mcpSessionStateView(status: Pick<McpSessionStatus, "state" | "closedAt">): { key: MessageKey; tone: McpStateTone } {
  if (status.closedAt !== undefined) return { key: "mcp.session.state.closed", tone: "off" };
  return { key: MCP_SESSION_STATE_KEYS[status.state], tone: SESSION_STATE_TONES[status.state] };
}

/** The sentence after the state word: `{path}` and `{time}`, and `{closedTime}` for a connection closed since. */
export function mcpSessionSummaryKey(status: Pick<McpSessionStatus, "state" | "closedAt">): MessageKey {
  return status.closedAt !== undefined ? "mcp.session.summary.closed" : MCP_SESSION_SUMMARY_KEYS[status.state];
}

/** A file problem other than this one means none of the file's servers is listed. */
export function isBlockingFileProblem(problem: McpConfigFileProblem): boolean {
  return problem.reason !== "auto-enable-codemode-invalid";
}

export interface McpServerGroup {
  scope: McpScope;
  /** Absent when the file was not read: a project the route refused (see the load's `projectError`). */
  file?: McpConfigFileInfo;
  servers: McpServerInfo[];
}

/**
 * The sidebar groups: Project first, as in the other panels, but only with a
 * project; Global always. The project group stays when its file is missing or
 * was not read, so the panel says so instead of hiding where project servers go.
 */
export function mcpServerGroups(data: Pick<McpResponse, "files" | "servers">, hasProject: boolean): McpServerGroup[] {
  const scopes: McpScope[] = hasProject ? ["project", "global"] : ["global"];
  return scopes.map((scope) => {
    const file = data.files.find((info) => info.scope === scope);
    return {
      scope,
      ...(file ? { file } : {}),
      servers: data.servers.filter((server) => server.scope === scope),
    };
  });
}

/** Turned-on and total entries, the `n/m` a group heading shows. */
export function mcpGroupCounts(servers: readonly Pick<McpServerInfo, "enabled">[]): { enabled: number; total: number } {
  return { enabled: servers.filter((server) => server.enabled).length, total: servers.length };
}

/** Why a group lists nothing, when it lists nothing. */
export function mcpGroupEmptyKey(group: McpServerGroup): MessageKey | undefined {
  if (group.servers.length > 0) return undefined;
  if (!group.file) return "mcp.group.notListed";
  if (group.file.problems.some(isBlockingFileProblem)) return "mcp.group.fileProblem";
  return "mcp.group.empty";
}

/**
 * What the detail pane says with no row selected: to pick one, or, with
 * nothing listed, that a file problem hides the servers or that there are none.
 */
export function mcpEmptyDetailKey(serverCount: number, files: readonly McpConfigFileInfo[]): MessageKey {
  if (serverCount > 0) return "mcp.selectItem";
  return files.some((file) => file.problems.some(isBlockingFileProblem)) ? "mcp.emptyFileProblem" : "mcp.empty";
}

/**
 * The row to select after a load: the remembered one while it still exists,
 * else the first server (the project's first), else none, which shows the
 * empty state. Code mode is always there.
 */
export function pickMcpSelection(groups: readonly McpServerGroup[], current: string | null): string | null {
  const keys = groups.flatMap((group) => group.servers.map(mcpServerKey));
  if (current === MCP_CODEMODE_SELECTION || (current !== null && keys.includes(current))) return current;
  return keys[0] ?? null;
}

export interface McpNoticeText {
  key: MessageKey;
  params?: Record<string, string>;
}

/** Why no session connects any server: MCP is off, with the reason the route gave. */
export function mcpUnavailableNotice(mcp: McpAvailability): McpNoticeText | undefined {
  if (mcp.available) return undefined;
  if (mcp.reason === "builtin-disabled") {
    return mcp.settingsPath
      ? { key: "mcp.unavailable.builtin-disabled", params: { path: mcp.settingsPath } }
      : { key: "mcp.unavailable.builtin-disabled-unknown" };
  }
  return { key: mcp.reason === "operator-disabled" ? "mcp.unavailable.operator-disabled" : "mcp.unavailable.internals-unavailable" };
}

type McpTrustNotice =
  /** The project servers do not connect; the trust notice, with Trust where `mcpProjectTrustable()` says so. */
  | (McpNoticeText & { kind: "untrusted" })
  /** They connect because an ancestor is trusted, which every folder under it shares. */
  | (McpNoticeText & { kind: "inherited" });

/**
 * What the panel says about the project's trust, only when the project has a
 * `.pi/mcp.json` (or a problem with one), since that is all trust changes here:
 * that its servers do not connect, naming the folder an inherited `false` was
 * recorded for, or that they connect through an ancestor's trust. The trust
 * dialog never opens for a folder trusted through a parent, so this is where
 * that trust is visible.
 *
 * Nothing is said for a folder that requires no trust, unless a decision
 * marks it untrusted: the reader lists a `.pi/mcp.json` that is a dangling
 * link, while the SDK's `existsSync` follows it, finds nothing, and so has
 * nothing to trust (`POST /api/project-trust` answers `trust-not-required`).
 * The footer's file problem explains that file instead.
 */
export function mcpTrustNotice(project: McpProjectInfo | undefined, projectFile: McpConfigFileInfo | undefined): McpTrustNotice | undefined {
  if (!project || !projectFile || (!projectFile.exists && projectFile.problems.length === 0)) return undefined;
  const { trust } = project;
  if (!trust) return { kind: "untrusted", key: "mcp.trust.unreadable" };
  if (!trust.requiresTrust && trust.decision !== false) return undefined;
  if (trust.decision === true) {
    return trust.inherited && trust.decisionPath
      ? { kind: "inherited", key: "mcp.trust.trustedThrough", params: { path: trust.decisionPath } }
      : undefined;
  }
  if (trust.decision === false && trust.inherited && trust.decisionPath) {
    return { kind: "untrusted", key: "mcp.trust.untrustedThrough", params: { path: trust.decisionPath } };
  }
  return { kind: "untrusted", key: "mcp.trust.untrusted" };
}

/**
 * Whether the untrusted notice offers Trust: only while the folder requires
 * trust and is not trusted, as the trust dialog and `POST /api/project-trust`
 * see it. Not for an unreadable `trust.json` (trusting would fail the same
 * way, and whether the folder needs trust is unknown), nor for an explicit
 * `false` on a folder that no longer requires trust (a dangling `.pi/mcp.json`
 * link), where POST answers `trust-not-required`.
 */
export function mcpProjectTrustable(project: McpProjectInfo | undefined): boolean {
  const trust = project?.trust;
  return trust !== undefined && trust.requiresTrust && !trust.trusted;
}

/** Every file problem, the global file's first, for the footer. */
export function mcpFileProblems(files: readonly McpConfigFileInfo[]): { file: McpConfigFileInfo; problem: McpConfigFileProblem }[] {
  return [...files]
    .sort((a, b) => (a.scope === b.scope ? 0 : a.scope === "global" ? -1 : 1))
    .flatMap((file) => file.problems.map((problem) => ({ file, problem })));
}

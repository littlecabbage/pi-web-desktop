import type { Ref } from "react";
import type { McpCodemodeInfo, McpScope, McpServerInfo } from "@pi-web-desktop/contracts/api-types";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { displayPathWithin } from "@pi-web-desktop/component-sdk/display-path";
import { displayMcpPath, revealHiddenCharacters } from "@web/settings/mcp/mcp-server-display";
import {
  ConfigButton,
  ConfigNotice,
  ConfigSidebarGroupLabel,
  ConfigSidebarGroupStatus,
  ConfigSidebarGroupSwitch,
  ConfigSidebarItem,
  ConfigSidebarText,
  ConfigStatusDot,
} from "@pi-web-desktop/ui/SettingsUi";
import {
  MCP_CODEMODE_SELECTION,
  MCP_ROW_STATE_BADGE_KEYS,
  mcpGroupCounts,
  mcpGroupEmptyKey,
  mcpRowStateLabelKey,
  mcpRowStateTone,
  mcpServerKey,
  mcpServerRowState,
  mcpStatusDot,
  type McpRowContext,
  type McpServerGroup,
} from "./mcp-config-helpers";
import { MCP_CODEMODE_STATE_KEYS, mcpCodemodeRowState, mcpCodemodeTone } from "./code-mode";
import { mcpGroupSwitchChecked, type McpWriteBlock } from "./access";
import { type McpTestBlock } from "./testing";
import { mcpSignInActive, type McpSignInRun } from "./mcp-sign-in-helpers";
import { scopeLabel } from "../settings-ui-helpers";
import type { Translate } from "@pi-web-desktop/i18n/types";
import { actionFailureText, type McpGroupStatus, type McpAddedNotice } from "./panel-state";

/**
 * What the last Add wrote, above the list: the server and its file, the folder
 * it trusted in the same step, the test that follows, and Sign in when that
 * test found the server asks for one. A project file is named from the
 * panel's folder (`./.pi/mcp.json`), which the subtitle shows, and that folder
 * as "this folder", as the Add button named it: two absolute paths took a
 * quarter of a phone screen. The detail pane's File row keeps the full path.
 */
export function McpAddedNoticeView({
  added,
  cwd,
  server,
  testing,
  signIn,
  signingOut,
  signInBlock,
  onSignIn,
}: {
  added: McpAddedNotice;
  /** The panel's project folder, which project paths are shown from. */
  cwd: string | null;
  /** The server as listed now; the notice goes once the file no longer defines it. */
  server: McpServerInfo;
  testing: boolean;
  signIn: McpSignInRun | undefined;
  /** A Sign out of the same server is on its way; it would cancel a sign-in started now on arrival. */
  signingOut: boolean;
  signInBlock: McpTestBlock | undefined;
  onSignIn: (server: McpServerInfo) => void;
}) {
  const { t } = useI18n();
  const name = revealHiddenCharacters(added.name);
  const path = added.scope === "project" && cwd ? revealHiddenCharacters(displayPathWithin(added.path, cwd)) : displayMcpPath(added.path);
  const status = server.status;
  const asksSignIn = !testing && status?.origin === "test" && status.state === "needs-auth" && server.usesOAuth;
  const signingIn = signIn?.starting === true || mcpSignInActive(signIn);
  return (
    <ConfigNotice
      action={asksSignIn && !signingIn && !signingOut && !signInBlock ? (
        <ConfigButton size="small" variant="primary" onClick={() => onSignIn(server)}>
          {t("mcp.signIn.button")}
        </ConfigButton>
      ) : undefined}
    >
      {added.trustedFolder === undefined
        ? t("mcp.add.added", { name, path })
        : added.trustedFolder === cwd
          ? t("mcp.add.addedTrustedHere", { name, path })
          : t("mcp.add.addedTrusted", { name, path, folder: displayMcpPath(added.trustedFolder) })}
      {testing && <> {t("mcp.add.testing")}</>}
      {asksSignIn && <> {t("mcp.add.needsSignIn")}</>}
    </ConfigNotice>
  );
}

export function McpCodemodeRow({
  codemode,
  active,
  rowRef,
  onSelect,
}: {
  codemode: McpCodemodeInfo;
  active: boolean;
  /** Set to this row's button while it is the selected one. */
  rowRef: Ref<HTMLButtonElement>;
  onSelect: (key: string) => void;
}) {
  const { t } = useI18n();
  const state = mcpCodemodeRowState(codemode);
  const stateText = t(MCP_CODEMODE_STATE_KEYS[state]);
  return (
    <ConfigSidebarItem
      ref={active ? rowRef : undefined}
      active={active}
      aria-label={t("mcp.codemode.rowLabel", { state: stateText })}
      onClick={() => onSelect(MCP_CODEMODE_SELECTION)}
    >
      <ConfigStatusDot {...mcpStatusDot(mcpCodemodeTone(state))} />
      <ConfigSidebarText className="is-grow">{t("mcp.codemode.title")}</ConfigSidebarText>
      <span className={`mcp-sidebar-badge is-${mcpCodemodeTone(state)}`}>{stateText}</span>
    </ConfigSidebarItem>
  );
}

/** What a group switch left undone, as the lines under the group's heading. */
function groupStatusText(status: McpGroupStatus, t: Translate): { note?: string; error?: string } {
  const note = status.keptOff > 0 ? t("mcp.groupKeptOff", { count: status.keptOff }) : undefined;
  const error = status.error
    ? `${t("mcp.actionFailed")} ${actionFailureText(status.error, t)}`
    : status.failures.length > 0
      ? [
          t("mcp.bulkFailed", { count: status.failures.length, total: status.total }),
          ...status.failures.map(({ name, failure }) => `${revealHiddenCharacters(name)}: ${actionFailureText(failure, t)}`),
        ].join("\n")
      : undefined;
  return { ...(note ? { note } : {}), ...(error ? { error } : {}) };
}

export function McpServerGroupList({
  group,
  context,
  selected,
  selectedRowRef,
  block,
  blockNoticeId,
  busy,
  controlsBusy,
  status,
  onSelect,
  onGroupSwitch,
}: {
  group: McpServerGroup;
  context: McpRowContext;
  selected: string | null;
  /** Set to the selected row's button, when it is in this group. */
  selectedRowRef: Ref<HTMLButtonElement>;
  /** Why the group's servers cannot be changed here. */
  block: McpWriteBlock | undefined;
  /** The notice above the list that says so. */
  blockNoticeId: string | undefined;
  busy: string | null;
  controlsBusy: boolean;
  status: McpGroupStatus | null;
  onSelect: (key: string) => void;
  onGroupSwitch: (scope: McpScope, servers: McpServerInfo[], enabled: boolean) => void;
}) {
  const { t } = useI18n();
  const { enabled, total } = mcpGroupCounts(group.servers);
  // On only while every server it can turn on is: a partial group reads as off beside its count, and one
  // click completes it; an entry it never turns on (PI_WEB_PASSWORD, not an object) cannot hold it off.
  const checked = mcpGroupSwitchChecked(group.servers);
  const emptyKey = mcpGroupEmptyKey(group);
  const statusText = status ? groupStatusText(status, t) : undefined;
  return (
    <div className="config-sidebar-group">
      <ConfigSidebarGroupLabel
        aside={total > 0 ? (
          <ConfigSidebarGroupSwitch
            enabled={enabled}
            total={total}
            checked={checked}
            disabled={controlsBusy || block !== undefined}
            loading={busy === `group:${group.scope}`}
            describedBy={block ? blockNoticeId : undefined}
            label={t(checked ? "mcp.groupSwitchOn" : "mcp.groupSwitchOff", { group: scopeLabel(group.scope, t) })}
            onChange={(next) => onGroupSwitch(group.scope, group.servers, next)}
          />
        ) : undefined}
      >
        {scopeLabel(group.scope, t)}
      </ConfigSidebarGroupLabel>
      {statusText && <ConfigSidebarGroupStatus note={statusText.note} error={statusText.error} />}
      {emptyKey && <div className="mcp-sidebar-group-empty">{t(emptyKey)}</div>}
      {group.servers.map((server) => {
        const key = mcpServerKey(server);
        const state = mcpServerRowState(server, context);
        const tone = mcpRowStateTone(state);
        const badgeKey = MCP_ROW_STATE_BADGE_KEYS[state];
        const name = revealHiddenCharacters(server.name);
        return (
          <ConfigSidebarItem
            key={key}
            ref={selected === key ? selectedRowRef : undefined}
            active={selected === key}
            // The dot is aria-hidden, so the state is part of the row's name.
            aria-label={t("mcp.rowLabel", { name, state: t(mcpRowStateLabelKey(state, server.status)) })}
            onClick={() => onSelect(key)}
          >
            <ConfigStatusDot {...mcpStatusDot(tone)} />
            <ConfigSidebarText className={`is-grow${tone === "on" ? "" : " is-muted"}`}>{name}</ConfigSidebarText>
            {badgeKey && <span className={`mcp-sidebar-badge is-${tone}`}>{t(badgeKey)}</span>}
          </ConfigSidebarItem>
        );
      })}
    </div>
  );
}

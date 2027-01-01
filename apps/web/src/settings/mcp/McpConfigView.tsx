import { useEffect, useId, useRef } from "react";
import type { McpExposure } from "@earendil-works/pi-coding-agent";
import type { CodemodeMode, McpCodemodePreference, McpScope, McpServerInfo } from "@pi-web-desktop/contracts/api-types";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { shortenPath } from "@pi-web-desktop/component-sdk/display-path";
import { displayMcpPath, mcpFileProblemDetail, revealHiddenCharacters } from "@web/settings/mcp/mcp-server-display";
import { focusAfterChange, focusIfLost } from "@web/platform/stacked-dialog";
import {
  ConfigButton,
  ConfigDetail,
  ConfigDetailStack,
  ConfigEmptyState,
  ConfigListAction,
  ConfigFooter,
  ConfigFooterStatus,
  ConfigNotice,
  ConfigPanelShell,
  ConfigSidebar,
  ConfigSidebarList,
  ConfigSplitView,
  ConfigTrustNotice,
} from "@pi-web-desktop/ui/SettingsUi";
import {
  MCP_CODEMODE_SELECTION,
  isBlockingFileProblem,
  mcpEmptyDetailKey,
  mcpFileProblems,
  mcpGroupCounts,
  mcpProjectTrustable,
  mcpRowContext,
  mcpServerGroups,
  mcpServerKey,
  mcpTrustNotice,
  mcpUnavailableNotice,
} from "./mcp-config-helpers";
import { MCP_READ_ONLY_KEYS, mcpInProjectView, mcpWriteBlock, mcpWritesOff, type McpWriteBlock } from "./access";
import { mcpEffectiveAutoEnableCodemode } from "./code-mode";
import { mcpTestBlock, mcpTestRunFor, mcpWithTestResults, type McpTestRun } from "./testing";
import { type McpActionFailure } from "./mcp-request";
import { McpAddServer, type McpAddActionRequest } from "./McpAddServer";
import { EMPTY_MCP_ADD_DRAFT, type McpAddDraft } from "./mcp-add-helpers";
import { mcpSignInBlock, mcpSignOutBlock, type McpSignInRun } from "./mcp-sign-in-helpers";
import {
  type McpConfigLoad,
  noticeText,
  failureText,
  actionFailureText,
  type McpCodemodeSaveState,
  type McpGroupStatus,
  type McpUndoNotice,
  type McpAddedNotice,
  type McpFocusBack,
  type McpActionErrorState,
} from "./panel-state";
import { McpAddedNoticeView, McpCodemodeRow, McpServerGroupList } from "./McpServerList";
import { McpServerDetail } from "./McpServerDetail";
import { McpCodemodeDetail } from "./McpCodeMode";

/** The panel for a load in any state, without the fetch; exported for tests. */
export function McpConfigView({
  cwd,
  load,
  selected,
  refreshing,
  embedded,
  codemodeSave = { saving: false, error: null },
  busy = null,
  actionError = null,
  groupStatus = null,
  undo = null,
  focusBack = null,
  tests = {},
  signIns = {},
  adding = false,
  addDraft = EMPTY_MCP_ADD_DRAFT,
  addFailure = null,
  added = null,
  onAddOpen = () => {},
  onAddDraftChange = () => {},
  onAddSubmit = () => {},
  onSelect,
  onRefresh,
  onCodemodeChange,
  onCodemodeModeChange = () => {},
  onCodemodeInlineBudgetSave = () => {},
  onServerSwitch = () => {},
  onServerSwitchInProject = () => {},
  onExposureChange = () => {},
  onGroupSwitch = () => {},
  onRemove = () => {},
  onUndo = () => {},
  onTest = () => {},
  onSignIn = () => {},
  onSignOut = () => {},
  onSignInPaste = () => {},
  onSignInCancel = () => {},
  onTrustProject,
  onClose,
}: {
  cwd: string | null;
  load: McpConfigLoad;
  selected: string | null;
  refreshing: boolean;
  embedded: boolean;
  codemodeSave?: McpCodemodeSaveState;
  /** The change on its way, if any: `switch:<key>`, `in-project:<key>`, `remove:<key>`, `sign-out:<key>`, `group:<scope>` or `undo`. */
  busy?: string | null;
  actionError?: McpActionErrorState | null;
  groupStatus?: McpGroupStatus | null;
  undo?: McpUndoNotice | null;
  /** The control the last answered change was started from, to give focus back to. */
  focusBack?: McpFocusBack | null;
  /** The panel's tests by server key: running, their last answer, or why one failed. */
  tests?: Readonly<Record<string, McpTestRun>>;
  /** The panel's sign-ins by server key: starting, the flow as last polled, or why a request failed. */
  signIns?: Readonly<Record<string, McpSignInRun>>;
  /** The add pane is shown instead of the selected row's detail. */
  adding?: boolean;
  addDraft?: McpAddDraft;
  /** Why the route refused the last Add. */
  addFailure?: McpActionFailure | null;
  /** What the last Add wrote, for its notice. */
  added?: McpAddedNotice | null;
  onAddOpen?: () => void;
  onAddDraftChange?: (draft: McpAddDraft) => void;
  onAddSubmit?: (request: McpAddActionRequest) => void;
  onSelect: (key: string) => void;
  onRefresh: () => void;
  onCodemodeChange: (preference: McpCodemodePreference) => void;
  /** Saves the global `codemode.mode`; "on" removes it, pi's default. */
  onCodemodeModeChange?: (mode: CodemodeMode) => void;
  /** Saves the global `codemode.inlineBudget`; null removes it, for pi's default. */
  onCodemodeInlineBudgetSave?: (budget: number | null) => void;
  onServerSwitch?: (server: McpServerInfo, enabled: boolean) => void;
  /** Turns a global server on or off in the listed project alone. */
  onServerSwitchInProject?: (server: McpServerInfo, enabled: boolean) => void;
  onExposureChange?: (server: McpServerInfo, exposure: McpExposure) => void;
  onGroupSwitch?: (scope: McpScope, servers: McpServerInfo[], enabled: boolean) => void;
  onRemove?: (server: McpServerInfo) => void;
  onUndo?: () => void;
  onTest?: (server: McpServerInfo) => void;
  onSignIn?: (server: McpServerInfo) => void;
  onSignOut?: (server: McpServerInfo) => void;
  onSignInPaste?: (server: McpServerInfo, flowId: string, value: string) => void;
  onSignInCancel?: (server: McpServerInfo, flowId: string) => void;
  onTrustProject?: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const unavailableNoticeId = useId();
  const trustNoticeId = useId();
  // The panel's own test results count as each server's status while they are the newest.
  const data = load.state === "loaded" ? mcpWithTestResults(load.data, tests) : undefined;
  const groups = data ? mcpServerGroups(data, Boolean(cwd)) : [];
  const context = data ? mcpRowContext(data) : undefined;
  const servers = groups.flatMap((group) => group.servers);
  const selectedServer = servers.find((server) => mcpServerKey(server) === selected);
  const addedServer = added ? servers.find((server) => mcpServerKey(server) === added.key) : undefined;
  const unavailable = data ? mcpUnavailableNotice(data.mcp) : undefined;
  // MCP off says more: no session connects anything then.
  const hostInactive = unavailable ? undefined : data?.hostInactive;
  const projectFile = data?.files.find((file) => file.scope === "project");
  const trustNotice = data ? mcpTrustNotice(data.project, projectFile) : undefined;
  // Trust only where the dialog would offer it: the folder requires trust and is not trusted.
  const onTrust = onTrustProject && mcpProjectTrustable(data?.project) ? onTrustProject : undefined;
  const offersTrust = trustNotice?.kind === "untrusted" && onTrust !== undefined;
  // The trust dialog hands focus back to Trust… when it closes, and after a
  // successful trust the reload removes that button with its notice: focus
  // would fall to the page behind Settings. It goes to the selected row
  // instead, which the reload keeps; focus anywhere else stays where it is.
  // No row is selected while the add pane is open or the list is empty, so
  // every fallback ends at the Add MCP server action, on screen whenever the
  // overview has loaded.
  const selectedRowRef = useRef<HTMLButtonElement>(null);
  const addActionRef = useRef<HTMLButtonElement>(null);
  const focusFallback = () => selectedRowRef.current ?? addActionRef.current;
  const offeredTrustRef = useRef(offersTrust);
  useEffect(() => {
    const offeredTrust = offeredTrustRef.current;
    offeredTrustRef.current = offersTrust;
    if (offeredTrust && !offersTrust) focusIfLost(document, focusFallback());
  }, [offersTrust]);
  // A removal unmounts the pane its Remove button sat in, and a finished or
  // expired undo the notice its Undo button sat in, so focus would fall to the
  // page behind Settings: it moves to Undo once offered, and to the selected
  // row once the notice goes. Focus anywhere else stays where it is.
  const undoButtonRef = useRef<HTMLButtonElement>(null);
  const undoToken = undo?.token;
  const shownUndoRef = useRef(undoToken);
  useEffect(() => {
    const shown = shownUndoRef.current;
    shownUndoRef.current = undoToken;
    if (undoToken !== undefined && undoToken !== shown) focusIfLost(document, undoButtonRef.current);
    else if (shown !== undefined && undoToken === undefined) focusIfLost(document, focusFallback());
  }, [undoToken]);
  const problems = data ? mcpFileProblems(data.files) : [];
  const counts = mcpGroupCounts(servers);
  const globalFile = data?.files.find((file) => file.scope === "global");
  const autoEnable = data ? mcpEffectiveAutoEnableCodemode(data) : undefined;
  const emptyKey = data ? mcpEmptyDetailKey(servers.length, data.files) : undefined;
  // Every control waits while a change, a Code mode save or a load is on its way, so the listing a click
  // acts on is the one shown, and one write's answer never replaces what another just saved.
  const controlsBusy = busy !== null || refreshing || codemodeSave.saving;
  // Waiting disables the control a change was started from, and a disabled
  // element loses focus to the page behind Settings. Once nothing waits (a
  // refused change waits for its reload too), focus goes back to it, or to the
  // selected row when it went away or stays disabled; only when it fell to the
  // page. Declared after the Undo effects: a removal that worked gives Undo
  // focus, and a later fallback must not take it.
  const handledFocusBackRef = useRef<McpFocusBack | null>(null);
  useEffect(() => {
    if (!focusBack || controlsBusy || handledFocusBackRef.current === focusBack) return;
    handledFocusBackRef.current = focusBack;
    if (focusBack.toSelectedRow) focusIfLost(document, focusFallback());
    else focusAfterChange(document, focusBack.control, focusFallback());
  }, [focusBack, controlsBusy]);
  const writeBlock = (scope: McpScope): McpWriteBlock | undefined => (data ? mcpWriteBlock(scope, data) : undefined);
  const writesOff = data ? mcpWritesOff(data.mcp) : false;
  const projectServers = groups.find((group) => group.scope === "project")?.servers ?? [];
  const projectBlock = writeBlock("project");
  // The notices above the list say why a switch cannot be used; a disabled one points at them.
  const blockNoticeId = (block: McpWriteBlock | undefined) => {
    if (block === "mcp-off") return unavailable ? unavailableNoticeId : undefined;
    return block && trustNotice?.kind === "untrusted" ? trustNoticeId : undefined;
  };
  const trustMessage = trustNotice?.kind === "untrusted"
    ? [
        noticeText(trustNotice, t),
        projectBlock && projectBlock !== "mcp-off" && projectServers.length > 0 ? t(MCP_READ_ONLY_KEYS[projectBlock]) : null,
      ].filter(Boolean).join(" ")
    : "";

  return (
    <ConfigPanelShell
      embedded={embedded}
      title={t("settings.mcp")}
      subtitle={cwd ? shortenPath(cwd) : undefined}
      closeLabel={t("i18n.close")}
      onClose={onClose}
    >
      {/* Up to six at once: they scroll in their own box, so the list and the pane keep most of the height. */}
      <div className="mcp-config-notices">
        {unavailable && (
          <ConfigNotice id={unavailableNoticeId}>
            {noticeText(unavailable, t)}
            {writesOff && <> {t(MCP_READ_ONLY_KEYS["mcp-off"])}</>}
            {data && !data.mcp.available && data.mcp.detail && (
              <> <code className="mcp-config-chip">{revealHiddenCharacters(data.mcp.detail)}</code></>
            )}
          </ConfigNotice>
        )}
        {hostInactive && (
          <ConfigNotice>{t("mcp.hostInactive", { path: displayMcpPath(hostInactive.cwd), owner: displayMcpPath(hostInactive.owner) })}</ConfigNotice>
        )}
        {load.state === "loaded" && load.projectError && (
          <ConfigNotice>{t("mcp.projectNotListed", { reason: failureText(load.projectError, t) })}</ConfigNotice>
        )}
        {trustNotice?.kind === "untrusted" && (
          <ConfigTrustNotice id={trustNoticeId} message={trustMessage} trustLabel={t("mcp.trust.trustButton")} onTrust={onTrust} />
        )}
        {trustNotice?.kind === "inherited" && <ConfigNotice>{noticeText(trustNotice, t)}</ConfigNotice>}
        {undo && (
          <ConfigNotice
            action={undo.error?.reason === "undo-unavailable" ? undefined : (
              <ConfigButton ref={undoButtonRef} size="small" onClick={onUndo} disabled={undo.undoing || controlsBusy}>
                {undo.undoing ? t("mcp.undoing") : t("mcp.undo")}
              </ConfigButton>
            )}
          >
            {t("mcp.removed", { name: revealHiddenCharacters(undo.name), path: displayMcpPath(undo.path) })}
            {undo.error && <> {t("mcp.undoFailed")} {actionFailureText(undo.error, t)}</>}
          </ConfigNotice>
        )}
        {added && data && addedServer && (
          <McpAddedNoticeView
            added={added}
            cwd={cwd}
            server={addedServer}
            testing={tests[added.key]?.running === true}
            signIn={signIns[added.key]}
            signingOut={busy === `sign-out:${added.key}`}
            signInBlock={addedServer ? mcpSignInBlock(addedServer, data) : undefined}
            onSignIn={onSignIn}
          />
        )}
      </div>

      <ConfigSplitView>
        <ConfigSidebar>
          <ConfigSidebarList>
            {load.state === "loading" ? (
              <div className="config-sidebar-message">{t("i18n.loading")}</div>
            ) : load.state === "failed" ? (
              <div role="alert" className="config-sidebar-message is-error">
                {t("mcp.loadFailed")} {failureText(load.error, t)}
              </div>
            ) : data && context ? (
              <>
                {/* First, so the 190px phone sidebar always shows it, however many servers follow. */}
                <div className="config-sidebar-group">
                  <McpCodemodeRow
                    codemode={data.codemode}
                    active={!adding && selected === MCP_CODEMODE_SELECTION}
                    rowRef={selectedRowRef}
                    onSelect={onSelect}
                  />
                </div>
                {groups.map((group) => {
                  const block = writeBlock(group.scope);
                  return (
                    <McpServerGroupList
                      key={group.scope}
                      group={group}
                      context={context}
                      selected={adding ? null : selected}
                      selectedRowRef={selectedRowRef}
                      block={block}
                      blockNoticeId={blockNoticeId(block)}
                      busy={busy}
                      controlsBusy={controlsBusy}
                      status={groupStatus?.scope === group.scope ? groupStatus : null}
                      onSelect={onSelect}
                      onGroupSwitch={onGroupSwitch}
                    />
                  );
                })}
              </>
            ) : null}
          </ConfigSidebarList>
          {data && (
            <ConfigListAction ref={addActionRef} active={adding} onClick={onAddOpen}>
              {t("mcp.add.action")}
            </ConfigListAction>
          )}
        </ConfigSidebar>

        <ConfigDetail>
          <ConfigDetailStack className="is-fill">
            {!data || !context || !autoEnable || !emptyKey ? null : adding ? (
              <McpAddServer
                data={data}
                cwd={cwd}
                draft={addDraft}
                busy={busy === "add"}
                controlsBusy={controlsBusy}
                failure={addFailure}
                onDraftChange={onAddDraftChange}
                onSubmit={onAddSubmit}
                onTrustProject={onTrust}
              />
            ) : selected === MCP_CODEMODE_SELECTION ? (
              <McpCodemodeDetail
                codemode={data.codemode}
                autoEnable={autoEnable}
                save={codemodeSave}
                serverBusy={busy !== null}
                onChange={onCodemodeChange}
                onModeChange={onCodemodeModeChange}
                onInlineBudgetSave={onCodemodeInlineBudgetSave}
              />
            ) : selectedServer ? (
              <McpServerDetail
                key={mcpServerKey(selectedServer)}
                server={selectedServer}
                context={context}
                codemode={data.codemode}
                toolSearchDisabled={data.toolSearchDisabled}
                autoEnable={autoEnable}
                block={writeBlock(selectedServer.scope)}
                blockNoticeId={blockNoticeId(writeBlock(selectedServer.scope))}
                uncheckedSaid={unavailable?.key === "mcp.unavailable.internals-unavailable"}
                inProject={mcpInProjectView(selectedServer, data)}
                inProjectBlock={writeBlock("project")}
                savedWhileOff={!data.mcp.available && !writesOff}
                busy={busy}
                controlsBusy={controlsBusy}
                actionError={actionError?.key === mcpServerKey(selectedServer) ? actionError.failure : null}
                test={mcpTestRunFor(tests[mcpServerKey(selectedServer)], selectedServer)}
                testBlock={mcpTestBlock(selectedServer, data)}
                signIn={signIns[mcpServerKey(selectedServer)]}
                signInBlock={mcpSignInBlock(selectedServer, data)}
                signOutBlock={mcpSignOutBlock(selectedServer, data)}
                onSwitch={onServerSwitch}
                onSwitchInProject={onServerSwitchInProject}
                onShowServer={(key) => {
                  onSelect(key);
                  // The pane the button sat in goes with the selection: focus follows to the row now selected.
                  requestAnimationFrame(() => focusIfLost(document, focusFallback()));
                }}
                onExposureChange={onExposureChange}
                onRemove={onRemove}
                onTest={onTest}
                onSignIn={onSignIn}
                onSignOut={onSignOut}
                onSignInPaste={onSignInPaste}
                onSignInCancel={onSignInCancel}
              />
            ) : (
              <ConfigEmptyState>
                {emptyKey === "mcp.empty"
                  ? t(emptyKey, { globalPath: displayMcpPath(globalFile?.path ?? "~/.pi/agent/mcp.json") })
                  : t(emptyKey)}
              </ConfigEmptyState>
            )}
          </ConfigDetailStack>
        </ConfigDetail>
      </ConfigSplitView>

      <ConfigFooter
        status={problems.length > 0 ? (
          <ConfigFooterStatus
            tone={problems.some(({ problem }) => isBlockingFileProblem(problem)) ? "error" : "warning"}
            summary={problems.length === 1 ? t("mcp.footer.fileProblem") : t("mcp.footer.fileProblems", { count: problems.length })}
            details={problems.map(({ file, problem }) => {
              const detail = mcpFileProblemDetail(problem, file.realPath);
              return (
                <>
                  <code className="mcp-config-chip">{displayMcpPath(file.path)}</code>{" "}
                  {t(`mcp.fileProblem.${problem.reason}`)}
                  {detail && <> <code className="mcp-config-chip">{detail}</code></>}
                </>
              );
            })}
          />
        ) : (
          <ConfigFooterStatus summary={counts.total > 0 ? t("mcp.serverCount", { enabled: counts.enabled, total: counts.total }) : ""} />
        )}
      >
        {!embedded && <ConfigButton onClick={onClose}>{t("i18n.close")}</ConfigButton>}
        <ConfigButton variant="secondary" onClick={onRefresh} disabled={controlsBusy}>
          {t("i18n.refresh")}
        </ConfigButton>
      </ConfigFooter>
    </ConfigPanelShell>
  );
}

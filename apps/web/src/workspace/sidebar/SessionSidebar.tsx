import { saveShowIgnoredFiles } from "@web/workspace/sidebar/sidebar-prefs";
import { NEW_SESSION_SHORTCUT } from "@web/platform/useKeyboardShortcuts";
import { DirectoryPicker } from "@web/platform/DirectoryPicker";
import { DesktopFileActions, DesktopFilesHeader, FilesDestination } from "../files/explorer/DesktopFiles";
import { GitSections } from "@web/component-host/GitSections";
import { FileExplorer } from "../files/explorer/FileExplorer";
import { PiWebTitle } from "./PiWebTitle";
import { ProjectWorktreePicker } from "../projects/ProjectWorktreePicker";
import { Button, Input } from "@pi-web-desktop/ui/ui";
import { SessionSearch } from "./SessionSearch";
import { SessionTree } from "./SessionTree";
import { SidebarMenu } from "./SidebarMenu";
import { SidebarToast } from "./SidebarToast";
import {
  ChangesIcon,
  CheckIcon,
  ChevronIcon,
  ClockIcon,
  EyeIcon,
  FolderIcon,
  FolderPlusIcon,
  MessageIcon,
  MoreIcon,
  NewChatIcon,
  PanelLeftIcon,
  RefreshIcon,
  SearchIcon,
  TerminalIcon,
  UploadIcon,
} from "@pi-web-desktop/ui/SidebarIcons";
import { ToolbarIconButton } from "./ToolbarIconButton";
import type { Props } from "./sidebar-types";
import { buttonAnchor } from "./sidebar-focus";
import { useProjectPicker } from "./useProjectPicker";
import { useSidebarPanels } from "./useSidebarPanels";
import { useSidebarGroupState } from "./useSidebarGroupState";
import { useSidebarFeedback } from "./useSidebarFeedback";
import { useSidebarCatalog } from "./useSidebarCatalog";
import { useProjectNavigation } from "./useProjectNavigation";
import { useProjectTree } from "./useProjectTree";
import { useSidebarTreeFocus } from "./useSidebarTreeFocus";
import { useFamilyActions } from "./useFamilyActions";
import { useTreeReveal } from "./useTreeReveal";
import { useSidebarMenuActions } from "./useSidebarMenuActions";
import { useSidebarGroupActions } from "./useSidebarGroupActions";
import { useSidebarContextMenu } from "./useSidebarContextMenu";
import { useTreeBindings } from "./useTreeBindings";

export function SessionSidebar(props: Props) {
  const projectPicker = useProjectPicker(props);
  const sidebarPanels = useSidebarPanels(props);
  const groupState = useSidebarGroupState();
  const feedback = useSidebarFeedback(props, projectPicker);
  const catalog = useSidebarCatalog({ props, projectPicker, sidebarPanels, feedback });
  const projectNavigation = useProjectNavigation({ props, projectPicker, sidebarPanels, feedback, catalog });
  const projectTree = useProjectTree({ props, projectPicker, groupState, catalog, projectNavigation });
  const treeFocus = useSidebarTreeFocus({
    props, projectPicker, sidebarPanels, groupState, feedback, catalog, projectNavigation, projectTree,
  });
  const familyActions = useFamilyActions({ props, projectPicker, feedback, catalog, treeFocus });
  const treeRevealState = useTreeReveal({
    props, projectPicker, sidebarPanels, groupState, feedback, catalog, projectNavigation, projectTree,
    treeFocus,
  });
  const menuActions = useSidebarMenuActions({
    props, projectPicker, sidebarPanels, groupState, feedback, catalog, projectTree, treeFocus, familyActions,
    treeRevealState,
  });
  const groupActions = useSidebarGroupActions({
    props, projectPicker, sidebarPanels, groupState, feedback, projectNavigation, projectTree, treeFocus,
    treeRevealState,
  });
  const contextMenu = useSidebarContextMenu({
    projectPicker, sidebarPanels, feedback, catalog, projectTree, treeFocus, familyActions, menuActions,
    groupActions,
  });
  const treeBindings = useTreeBindings({
    props, projectPicker, sidebarPanels, groupState, feedback, catalog, projectNavigation, projectTree,
    treeFocus, familyActions, menuActions, groupActions, contextMenu,
  });

  const {
    selectedSessionId, onSelectSideChat, initialSessionId, onOpenFile, onFileEntryMoved, onFileEntryDeleted,
    onOpenTerminal, onExplorerRefresh, onAtMention, onAtMentions, renderWorkspaceEntry, onCollapseSidebar,
    desktopFilesHost, onDesktopFilesClose, desktopActiveFilePath,
  } = props;
  const { t, isMobile, homeDir, filesPickerRef, reloadWorktrees } = projectPicker;
  const {
    explorerKey, setExplorerKey, explorerUploadBusy, setExplorerUploadBusy, fileSearchOpen, setFileSearchOpen,
    sessionSearchOpen, setSessionSearchOpen, sessionSearchQuery, setSessionSearchQuery, changesCount,
    setChangesCount, changesCollapsed, setChangesCollapsed, hasGraph, desktopFilesView, showIgnoredFiles,
    setShowIgnoredFiles, explorerRefreshDone, setExplorerRefreshDone, explorerRefreshTimerRef, fileExplorerRef,
    uploadButtonRef, desktopFiles, sessionTabs, sidebarTab, searchFocus, sessionsTabRef, filesTabRef,
    sessionsPanelRef, filesPanelRef,
  } = sidebarPanels;
  const { endArchiveMotion, setArchiveView, archiveMotion } = groupState;
  const {
    menu, setMenu, treeReveal, handleRevealHandled, archiveReveal, handleArchiveRevealHandled, toast, setToast,
    fileToast, showFileToast, dismissFileToast, customPathOpen, customPathValue, customPathError,
    customPathValidating, commitCustomPath, handleCustomPathClick, openDefaultDirectory, cancelCustomPath,
  } = feedback;
  const { allSessions, headerRef, explorerScrollRef, searchButtonRef, fileManagerReveal } = catalog;
  const {
    restoredRef, createWorktree, handleRemoveWorktree, handleFilesPick, handleSelectSessionFromList,
    openSessionSearchRef, openDesktopFiles, newSessionCwd, newSessionCwdGone, handleNewSession,
  } = projectNavigation;
  const {
    archiveIndex, projectActivity, inactiveWorktreeSelector, model, archiveRows, archiveGroups, projectNames,
    projectChoiceList, newSessionContext,
  } = projectTree;
  const { switchTab, rememberScroll, archiveBackRef, sidebarFocusRef, handleTabKeyDown } = treeFocus;
  const { openArchiveMenu } = menuActions;
  const { closeMenu, handleToggleListMode } = groupActions;
  const { menuTitle, menuLabel, menuWidth, menuBody, menuItems } = contextMenu;
  const {
    treeProps, explorerCwd, changedFilesTitle, changesKeyRef, changesKeyDisabled, sessionsShown, searchesFiles,
    listModePressed, fitHeader, archivedCount,
  } = treeBindings;

  // Actions in the mobile Files tab.
  const terminalButton = (
    <ToolbarIconButton
      onClick={() => { if (explorerCwd) onOpenTerminal?.(explorerCwd); }}
      disabled={!explorerCwd || !onOpenTerminal}
      title={t("terminal.open")}
    >
      <TerminalIcon size={14} />
    </ToolbarIconButton>
  );
  const uploadButton = (
    <ToolbarIconButton
      ref={uploadButtonRef}
      onClick={() => {
        const opener = uploadButtonRef.current;
        if (!opener) return;
        setMenu((current) => (current?.kind === "upload" ? null : { kind: "upload", anchor: buttonAnchor(opener, "end"), opener }));
      }}
      disabled={!explorerCwd || explorerUploadBusy}
      expanded={menu?.kind === "upload"}
      title={t("sidebar.uploadFilesTitle")}
    >
      <UploadIcon size={14} />
    </ToolbarIconButton>
  );
  const newFolderButton = (
    <ToolbarIconButton
      onClick={() => {
        // The new folder's row is in the tree: the changes view gives way.
        setChangesCollapsed(true);
        fileExplorerRef.current?.createFolder();
      }}
      disabled={!explorerCwd}
      title={t("files.newFolder")}
    >
      <FolderPlusIcon size={14} />
    </ToolbarIconButton>
  );
  const refreshFiles = () => {
    if (onExplorerRefresh) onExplorerRefresh();
    else setExplorerKey((k) => k + 1);
    setExplorerRefreshDone(true);
    if (explorerRefreshTimerRef.current) clearTimeout(explorerRefreshTimerRef.current);
    explorerRefreshTimerRef.current = setTimeout(() => setExplorerRefreshDone(false), 2000);
  };
  const refreshButton = (
    <ToolbarIconButton
      onClick={refreshFiles}
      disabled={!explorerCwd}
      title={t("sidebar.refreshExplorer")}
      done={explorerRefreshDone}
    >
      {explorerRefreshDone ? <CheckIcon size={14} /> : <RefreshIcon size={14} />}
    </ToolbarIconButton>
  );
  const toggleIgnoredFiles = () => {
    const next = !showIgnoredFiles;
    setShowIgnoredFiles(next);
    saveShowIgnoredFiles(next);
  };
  const ignoredFilesButton = (
    <ToolbarIconButton
      onClick={toggleIgnoredFiles}
      disabled={!explorerCwd}
      title={t("sidebar.showIgnoredFiles")}
      pressed={showIgnoredFiles}
      className="sidebar-files-views-start"
    >
      <EyeIcon size={14} />
    </ToolbarIconButton>
  );
  // The tree's second view, its changes: there without changes too,
  // disabled, so nothing moves as an agent edits files and commits.
  const changesButton = (
    <ToolbarIconButton
      ref={changesKeyRef}
      onClick={() => setChangesCollapsed((collapsed) => !collapsed)}
      disabled={changesKeyDisabled}
      title={t("sidebar.changedFiles", { count: changesCount })}
      pressed={!changesKeyDisabled && !changesCollapsed}
    >
      <ChangesIcon size={14} />
    </ToolbarIconButton>
  );

  return (
    <div
      className={`session-sidebar${toast ? " has-toast" : ""}`}
      onFocus={(event) => { sidebarFocusRef.current = event.target; }}
      onBlur={(event) => { if (event.relatedTarget === null && !document.hasFocus()) return; if (!event.currentTarget.contains(event.relatedTarget)) sidebarFocusRef.current = null; }}
    >
      {customPathOpen && (
        <DirectoryPicker
          initialPath={customPathValue}
          busy={customPathValidating}
          error={customPathError}
          onCancel={cancelCustomPath}
          onSelect={(path) => void commitCustomPath(path)}
        />
      )}
      {/* Only the Sessions and Files buttons belong to the mobile tablist. */}
      <div ref={headerRef} className="sidebar-header">
        {renderWorkspaceEntry ? renderWorkspaceEntry(fitHeader) : desktopFiles && <PiWebTitle onWidthChange={fitHeader} />}
        {sessionTabs && (
          <div className="sidebar-tabs-list" role="tablist" aria-label={t("sidebar.tabsLabel")}>
            <button
              ref={sessionsTabRef}
              type="button"
              role="tab"
              id="session-sidebar-tab-sessions"
              aria-selected={sidebarTab === "sessions"}
              aria-controls="session-sidebar-panel-sessions"
              tabIndex={sidebarTab === "sessions" ? 0 : -1}
              className={`sidebar-tab${sidebarTab === "sessions" ? " is-selected" : ""}`}
              onClick={() => switchTab("sessions")}
              onKeyDown={handleTabKeyDown}
            >
              <MessageIcon size={13} className="sidebar-tab-icon" />
              <span className="sidebar-tab-label">{t("sidebar.tabSessions")}</span>
            </button>
            <button
              ref={filesTabRef}
              type="button"
              role="tab"
              id="session-sidebar-tab-files"
              aria-selected={sidebarTab === "files"}
              aria-controls="session-sidebar-panel-files"
              tabIndex={sidebarTab === "files" ? 0 : -1}
              title={changedFilesTitle}
              className={`sidebar-tab${sidebarTab === "files" ? " is-selected" : ""}`}
              onClick={() => switchTab("files")}
              onKeyDown={handleTabKeyDown}
            >
              <FolderIcon size={13} className="sidebar-tab-icon" />
              <span className="sidebar-tab-label">{t("sidebar.tabFiles")}</span>
              {explorerCwd && changesCount > 0 && <span className="sidebar-tab-count" aria-hidden="true">{changesCount}</span>}
            </button>
          </div>
        )}
        <span className="sidebar-header-spacer" />
        <button
          type="button"
          className={`sidebar-search-toggle sidebar-list-mode-toggle${listModePressed ? " is-active" : ""}`}
          aria-pressed={listModePressed}
          aria-label={t("sidebar.listRecent")}
          title={t("sidebar.listRecent")}
          onClick={handleToggleListMode}
        >
          <ClockIcon size={15} />
        </button>
        <button
          type="button"
          className="sidebar-new-button"
          onClick={(event) => handleNewSession(event.currentTarget)}
          disabled={!newSessionCwd}
          aria-label={t("sidebar.new")}
          title={newSessionCwd
            ? newSessionCwdGone
              ? t("sidebar.newSessionFolderGone", { path: newSessionCwd })
              : `${t("sidebar.newSessionTitle", { path: newSessionCwd })} (${NEW_SESSION_SHORTCUT})`
            : t("sidebar.selectProject")}
          aria-keyshortcuts="Control+Alt+N"
        >
          <NewChatIcon size={15} />
        </button>
        <button
          ref={searchButtonRef}
          type="button"
          onClick={() => {
            // The search of the tab in view: the files tab's searches its
            // files; without a folder there, it opens the sessions tab's.
            if (searchesFiles) {
              setFileSearchOpen((open) => !open);
              return;
            }
            if (!sessionsShown) {
              openSessionSearchRef.current();
              return;
            }
            setSessionSearchOpen((open) => !open);
          }}
          title={searchesFiles ? t("sidebar.searchFiles") : t("sidebar.toggleSessionSearch")}
          aria-label={searchesFiles ? t("sidebar.searchFiles") : t("sidebar.toggleSessionSearch")}
          aria-expanded={searchesFiles ? fileSearchOpen : sessionSearchOpen}
          aria-controls={searchesFiles ? "file-search-input" : "session-search-input"}
          className={`sidebar-search-toggle${(searchesFiles ? fileSearchOpen : sessionSearchOpen) ? " is-active" : ""}`}
        >
          <SearchIcon size={15} />
        </button>
        {onCollapseSidebar && (
          <button
            type="button"
            className="sidebar-search-toggle sidebar-collapse-toggle"
            onClick={onCollapseSidebar}
            title={t("sidebar.hide")}
            aria-label={t("sidebar.hide")}
          >
            <PanelLeftIcon size={15} />
          </button>
        )}
      </div>

      {/* Sessions: every project's sessions, or the archive. A tab's panel,
          or the top section, always shown, filling what the files leave. */}
      <div
        ref={sessionsPanelRef}
        id="session-sidebar-panel-sessions"
        role={sessionTabs ? "tabpanel" : "region"}
        aria-label={desktopFiles ? t("sidebar.tabSessions") : undefined}
        aria-labelledby={sessionTabs ? "session-sidebar-tab-sessions" : undefined}
        hidden={!sessionsShown}
        className="sidebar-panel sidebar-sessions-panel"
        onScrollCapture={rememberScroll}
      >
        {sessionSearchOpen && (
          <div className="sidebar-search">
            <Input
              id="session-search-input"
              ref={searchFocus.input}
              type="search"
              dir="auto"
              autoFocus
              value={sessionSearchQuery}
              maxLength={200}
              aria-label={t("sidebar.searchSessions")}
              placeholder={t("sidebar.searchSessions")}
              onChange={(event) => setSessionSearchQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                  event.stopPropagation();
                  setSessionSearchQuery("");
                }
              }}
              className="sidebar-search-input h-7 bg-background text-xs"
            />
          </div>
        )}
        <SessionSearch
          open={sessionSearchOpen}
          query={sessionSearchQuery}
          selectedSessionId={selectedSessionId}
          onSelectSession={handleSelectSessionFromList}
          onSelectSideChat={onSelectSideChat}
          sessions={allSessions}
          archivedSessionIds={archiveIndex.ids}
          projectNames={projectNames}
        >
          {/* The tree and the archive view share one cell: the archive
              slides in over the tree and away from it again. */}
          <div className="sidebar-sessions-views">
            {/* Kept mounted under the archive view, so going back finds it as
                it was: inert while the archive slides in, then hidden. */}
            <div className="sidebar-sessions-view" hidden={archiveMotion.mainHidden} inert={archiveMotion.mainInert}>
              <SessionTree
                {...treeProps}
                rows={model.rows}
                emptyLabel={t("sidebar.noSessions")}
                reveal={treeReveal}
                onRevealHandled={handleRevealHandled}
              />
            </div>
            {/* Mounted while open and on its way out, inert then, so nothing
                in it is clicked twice; the tree is back under it at once. */}
            {archiveMotion.archiveMounted && (
              <div
                className={`sidebar-sessions-view sidebar-archive-view${archiveMotion.archiveClass ? ` ${archiveMotion.archiveClass}` : ""}`}
                inert={archiveMotion.archiveInert}
                onAnimationEnd={(event) => { if (event.target === event.currentTarget) endArchiveMotion(); }}
              >
                <div className="sidebar-archive-bar">
                  <Button
                    ref={archiveBackRef}
                    variant="ghost"
                    size="sm"
                    className="sidebar-archive-back h-auto px-1.5 py-0.5 text-foreground"
                    title={t("sidebar.backToSessions")}
                    aria-label={`${t("sidebar.backToSessions")}: ${t("sidebar.archivedCount", { count: archivedCount })}`}
                    onClick={() => setArchiveView(false)}
                  >
                    <ChevronIcon size={13} className="sidebar-icon-back" />
                    <span>{t("sidebar.archived")}</span>
                    <span className="sidebar-archive-count">· {archivedCount}</span>
                  </Button>
                  <button
                    type="button"
                    className={`sidebar-archive-menu-button${menu?.kind === "archive" ? " is-active" : ""}`}
                    title={t("sidebar.archiveActions")}
                    aria-label={t("sidebar.archiveActions")}
                    aria-haspopup="menu"
                    aria-expanded={menu?.kind === "archive"}
                    disabled={archiveGroups.length === 0}
                    onClick={(event) => openArchiveMenu(event.currentTarget)}
                  >
                    <MoreIcon size={13} />
                  </button>
                </div>
                <SessionTree
                  {...treeProps}
                  rows={archiveRows}
                  emptyLabel={t("sidebar.noArchived")}
                  reveal={archiveReveal}
                  onRevealHandled={handleArchiveRevealHandled}
                />
              </div>
            )}
          </div>
        </SessionSearch>
      </div>

      {/* The same picker and explorer live in the desktop rail or sidebar. */}
      <FilesDestination
        host={desktopFilesHost}
        ref={filesPanelRef}
        id="session-sidebar-panel-files"
        role={sessionTabs ? "tabpanel" : "region"}
        aria-label={sessionTabs ? undefined
          : desktopFilesView === "changes" ? t("files.tabChanges")
          : desktopFilesView === "graph" ? t("files.tabGraph")
          : t("sidebar.tabFiles")}
        aria-labelledby={sessionTabs ? "session-sidebar-tab-files" : undefined}
        hidden={sessionTabs && sidebarTab !== "files"}
        className="sidebar-panel sidebar-files-panel"
        onScrollCapture={rememberScroll}
      >
        {desktopFiles && (
          <DesktopFilesHeader
            hasGraph={hasGraph}
            view={desktopFilesView}
            count={explorerCwd ? changesCount : 0}
            onChange={openDesktopFiles}
            onOverlayClose={onDesktopFilesClose}
            onRefresh={explorerCwd ? refreshFiles : undefined}
            refreshed={explorerRefreshDone}
          />
        )}
        <div className="sidebar-files-body">
          <div className="sidebar-files-head">
            {/* Keep the picker mounted while refreshing the same project's worktrees. */}
            <ProjectWorktreePicker
              handleRef={filesPickerRef}
              layout={sessionTabs ? "stacked" : "row"}
              context={newSessionContext ?? { project: null, worktrees: null, currentWorktreePath: null, projects: projectChoiceList }}
              mobile={isMobile}
              label={t("sidebar.projectAndWorktree")}
              placeholder={initialSessionId && !restoredRef.current ? "" : t("sidebar.selectProject")}
              homeDir={homeDir}
              projectActivity={projectActivity}
              worktreeHint={inactiveWorktreeSelector}
              newWorktreeTitle={t("sidebar.createWorktreeTitle")}
              onPick={handleFilesPick}
              onUseDefaultDirectory={() => { void openDefaultDirectory(); }}
              onOpenFolder={handleCustomPathClick}
              onRefreshWorktrees={reloadWorktrees}
              onCreateWorktree={createWorktree}
              onRemoveWorktree={handleRemoveWorktree}
            />
            {desktopFiles && explorerCwd && desktopFilesView === "files" && (
              <DesktopFileActions
                onUpload={(kind) => fileExplorerRef.current?.openUploadPicker(kind)}
                uploadBusy={explorerUploadBusy}
                onCreateFolder={() => fileExplorerRef.current?.createFolder()}
                searchOpen={fileSearchOpen}
                onSearch={() => setFileSearchOpen((open) => !open)}
                onRefresh={refreshFiles}
                showIgnored={showIgnoredFiles}
                onToggleIgnored={toggleIgnoredFiles}
              />
            )}
            {sessionTabs && explorerCwd && (
              <div className="sidebar-files-actions" role="group" aria-label={t("sidebar.fileActions")}>
                {onOpenTerminal && terminalButton}
                {uploadButton}
                {newFolderButton}
                {refreshButton}
                {ignoredFilesButton}
                {changesButton}
              </div>
            )}
          </div>

          {/* Keep the tree, search and any upload alive across tab switches. */}
          <div ref={explorerScrollRef} className="sidebar-files-scroll scrollbar-subtle">
            {explorerCwd && (
              <div
                hidden={desktopFiles && desktopFilesView === "graph"}
                style={desktopFiles && desktopFilesView === "graph"
                  ? undefined
                  : { display: "flex", flexDirection: "column", minHeight: desktopFiles && desktopFilesView === "changes" ? undefined : "100%" }}
              >
                <FileExplorer
                  ref={fileExplorerRef}
                  cwd={explorerCwd}
                  onOpenFile={onOpenFile ?? (() => {})}
                  onToast={showFileToast}
                  fileManager={fileManagerReveal}
                  mobile={isMobile}
                  onEntryMoved={onFileEntryMoved}
                  onEntryDeleted={onFileEntryDeleted}
                  refreshKey={explorerKey}
                  onAtMention={onAtMention}
                  onAtMentions={onAtMentions}
                  onUploadBusyChange={setExplorerUploadBusy}
                  changesCollapsed={desktopFiles ? desktopFilesView !== "changes" : changesCollapsed}
                  gitTab={desktopFiles && desktopFilesView === "changes"}
                  activeFilePath={desktopFiles ? desktopActiveFilePath : null}
                  onChangesCountChange={setChangesCount}
                  fileSearchOpen={fileSearchOpen && (!desktopFiles || desktopFilesView === "files")}
                  onFileSearchOpenChange={setFileSearchOpen}
                  showHidden={showIgnoredFiles}
                />
              </div>
            )}
            {explorerCwd && desktopFiles && desktopFilesView === "graph" && hasGraph && (
              <GitSections cwd={explorerCwd} refreshKey={explorerKey} />
            )}
          </div>
        </div>
        <SidebarToast
          toast={fileToast}
          onDismiss={dismissFileToast}
          dismissLabel={t("sidebar.dismiss")}
          regionClassName="sidebar-files-toast-region"
        />
      </FilesDestination>

      <SidebarMenu
        open={menu !== null}
        anchor={menu?.anchor ?? null}
        sheet={isMobile}
        ariaLabel={menuLabel}
        title={menuTitle}
        items={menuItems}
        cancelLabel={t("sidebar.cancel")}
        focusCancel={menuBody !== null}
        onClose={closeMenu}
        returnFocusTo={menu?.opener ?? null}
        width={menuWidth}
      >
        {menuBody}
      </SidebarMenu>
      <SidebarToast toast={toast} onDismiss={() => setToast(null)} dismissLabel={t("sidebar.dismiss")} />
    </div>
  );
}

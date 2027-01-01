import { forwardRef } from "react";
import { IconButton, Input, PanelState, Progress, cn } from "@pi-web-desktop/ui/ui";
import { FileTree } from "./FileTreeRows";
import { GitChangesPanel } from "../../git/GitChangesPanel";
import { SearchIcon, UploadIcon } from "@pi-web-desktop/ui/SidebarIcons";
import { SidebarMenu, SidebarMenuQuestion } from "../../sidebar/SidebarMenu";
import { getFileName, getRelativeFilePath } from "@pi-web-desktop/contracts/file-paths";
import { firstShownFile } from "@web/workspace/files/explorer/search-tree";
import type { Props, FileExplorerHandle } from "./explorer-types";
import { FileManageContext } from "./file-management";
import { TreeNode } from "./TreeNode";
import { NewFolderRow } from "./InlineNameInput";
import { useFileExplorer } from "./useFileExplorer";

// React's types lack the folder picker's attribute.
const FOLDER_INPUT_PROPS = { webkitdirectory: "" } as React.InputHTMLAttributes<HTMLInputElement>;

export const FileExplorer = forwardRef<FileExplorerHandle, Props>(function FileExplorer(props, ref) {
  const {
  cwd,
  onOpenFile,
  onAtMention,
  changesCollapsed,
  gitTab = false,
  fileSearchOpen = false,
  onFileSearchOpenChange,
  showHidden = false,
  mobile = false,
} = props;
  const {
    t, roots, loading, error, expandedPaths, highlightedPaths, gitStatus, gitFiles, uploadPhase,
    uploadProgress, searchQuery, setSearchQuery, searchPaths, searchLoading, searchError, searchExpanded,
    setSearchExpanded, searchPathsQueryRef, setSearchEnterQuery, searchInputRef, fileDragActive,
    dropTargetPath, menu, setMenu, menuPath, draggingPath, uploadInputRef, uploadFolderInputRef, refreshToken,
    uploadBusy, hasSearchQuery, uploadLabel, searchRoots, gitStatusByPath, changedDirectoryPaths,
    handleToggleExpanded, handleUploadInput, manageApi, deleteNode, menuItems, handleExplorerDragEnter,
    handleExplorerDragOver, handleExplorerDragLeave, handleDropFiles, handleExplorerDrop,
    handleDropTargetChange,
  } = useFileExplorer(props, ref);

  return (
    <FileManageContext.Provider value={manageApi}>
    <div
      // A full-height column keeps the drag hint at the bottom of a short tree.
      className={cn("file-tree flex flex-col", mobile && "is-mobile", !gitTab && "min-h-full")}
      onDragEnter={handleExplorerDragEnter}
      onDragOver={handleExplorerDragOver}
      onDragLeave={handleExplorerDragLeave}
      onDrop={handleExplorerDrop}
    >
      <input ref={uploadInputRef} type="file" multiple hidden onChange={handleUploadInput} />
      <input ref={uploadFolderInputRef} type="file" hidden onChange={handleUploadInput} {...FOLDER_INPUT_PROPS} />
      {uploadBusy && (
        <div className="border-b border-border px-2 py-1.5">
          <div role="status" className="mb-1 truncate text-xs text-muted-foreground">
            {uploadLabel}
          </div>
          <Progress
            value={uploadPhase === "checking" ? null : uploadProgress}
            aria-label={uploadLabel}
          />
        </div>
      )}

      {fileSearchOpen && (
        <div className="px-2 pt-0.5 pb-1.5">
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-muted-foreground">
              <SearchIcon size={14} />
            </span>
            <Input
              ref={searchInputRef}
              className="h-7 pr-7 pl-7 text-xs"
              id="file-search-input"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key === "Enter") {
                  // Opens the first file as the tree shows it, as a click on it
                  // would; an Enter that ends an IME composition stays the IME's.
                  event.preventDefault();
                  const query = searchQuery.trim();
                  if (!query) return;
                  if (searchLoading || searchPathsQueryRef.current !== query) {
                    setSearchEnterQuery(query);
                    return;
                  }
                  const file = firstShownFile(searchRoots, (folder) => searchExpanded.has(folder.fullPath));
                  if (file) onOpenFile(file.fullPath, file.name);
                  return;
                }
                if (event.key !== "Escape") return;
                // Handled here: the debug panel and other document listeners leave this Escape alone.
                event.preventDefault();
                onFileSearchOpenChange?.(false);
              }}
              placeholder={t("sidebar.searchFilesPlaceholder")}
              aria-label={t("sidebar.searchFiles")}
            />
            {searchQuery && (
              <IconButton
                className="absolute top-1/2 right-0 -translate-y-1/2"
                onClick={() => { setSearchQuery(""); searchInputRef.current?.focus(); }}
                title={t("sidebar.clearSearch")}
                aria-label={t("sidebar.clearSearch")}
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 6 6 18" /><path d="m6 6 12 12" />
                </svg>
              </IconButton>
            )}
          </div>
          {hasSearchQuery && (
            <div className="pt-1">
              {searchLoading && <PanelState tone="loading">{t("sidebar.searchingFiles")}</PanelState>}
              {!searchLoading && searchError && <PanelState tone="error">{t("i18n.networkError")}</PanelState>}
              {!searchLoading && !searchError && searchPaths.length === 0 && <PanelState>{t("sidebar.noMatchingFiles")}</PanelState>}
              {!searchLoading && !searchError && searchPaths.length > 0 && (
                <FileTree label={t("sidebar.searchFiles")}>
                  {searchRoots.map((node) => (
                    <TreeNode
                      key={`${searchQuery}:${node.fullPath}`}
                      node={node}
                      depth={0}
                      cwd={cwd}
                      onOpenFile={onOpenFile}
                      onAtMention={onAtMention}
                      expandedPaths={searchExpanded}
                      onToggleExpanded={(fullPath, open) => {
                        setSearchExpanded((prev) => {
                          const next = new Set(prev);
                          if (open) next.add(fullPath); else next.delete(fullPath);
                          return next;
                        });
                      }}
                      highlightedPaths={highlightedPaths}
                      gitStatusByPath={gitStatusByPath}
                      changedDirectoryPaths={changedDirectoryPaths}
                      dropTargetPath={dropTargetPath}
                      onDropFiles={handleDropFiles}
                      onDropTargetChange={handleDropTargetChange}
                      t={t}
                    />
                  ))}
                </FileTree>
              )}
            </div>
          )}
        </div>
      )}

      <GitChangesPanel
        key={cwd}
        cwd={cwd}
        status={gitStatus}
        dedicated={gitTab}
        collapsed={changesCollapsed}
        activeFilePath={manageApi.activeFilePath}
        menuPath={menuPath}
        mobile={mobile}
        onOpenFile={onOpenFile}
        onAtMention={onAtMention}
        onMenu={manageApi.openMenu}
        t={t}
      />

      {!gitTab && (changesCollapsed || gitFiles.length === 0) && (!fileSearchOpen || !hasSearchQuery) && (
        <div className="px-[var(--workspace-row-inset)] py-[2px]">
          {loading ? (
            <PanelState tone="loading">{t("files.loading")}</PanelState>
          ) : error ? (
            <PanelState tone="error">{error}</PanelState>
          ) : (
            <NewFolderRow directory={cwd} depth={0} />
          )}
          {!loading && !error && roots.length > 0 && (
            <FileTree label={t("sidebar.tabFiles")}>
              {roots.map((node) => (
                <TreeNode
                  key={node.fullPath}
                  node={node}
                  depth={0}
                  cwd={cwd}
                  onOpenFile={onOpenFile}
                  onAtMention={onAtMention}
                  expandedPaths={expandedPaths}
                  onToggleExpanded={handleToggleExpanded}
                  refreshToken={refreshToken}
                  highlightedPaths={highlightedPaths}
                  gitStatusByPath={gitStatusByPath}
                  changedDirectoryPaths={changedDirectoryPaths}
                  showHidden={showHidden}
                  dropTargetPath={dropTargetPath}
                  onDropFiles={handleDropFiles}
                  onDropTargetChange={handleDropTargetChange}
                  t={t}
                />
              ))}
            </FileTree>
          )}
          {!loading && !error && roots.length === 0 && <PanelState>{t("files.noFiles")}</PanelState>}
        </div>
      )}

      {/* Last, pinned to the panel's bottom: at the top it pushed every row
          down as a drag came in, so the row under the pointer changed. The
          auto margin keeps it there below a short tree (sticky alone left it
          right under the last row, moving down as hovered folders opened);
          sticky keeps it in view below a long one. Drags pass through it to
          the row it covers. */}
      {fileDragActive && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none sticky bottom-0 z-1 mt-auto flex items-center gap-1.5 border-t border-border bg-sidebar px-2 py-1.5 text-[length:var(--workspace-meta-size)] text-primary select-none"
        >
          <UploadIcon size={13} className="shrink-0" />
          {t(draggingPath ? "files.dropToMove" : "files.dropToUpload", {
            directory: dropTargetPath
              ? (getRelativeFilePath(dropTargetPath, cwd) || dropTargetPath)
              : (getFileName(cwd) || cwd),
          })}
        </div>
      )}
      <SidebarMenu
        open={menu !== null}
        anchor={menu?.anchor ?? null}
        sheet={mobile}
        ariaLabel={t("sidebar.fileActions")}
        title={menu?.node.name}
        items={menu?.askDelete ? undefined : menuItems}
        cancelLabel={t("sidebar.cancel")}
        focusCancel={Boolean(menu?.askDelete)}
        focusKey={menu?.askDelete ? "ask-delete" : "items"}
        onClose={() => setMenu(null)}
        returnFocusTo={menu?.opener ?? null}
      >
        {menu?.askDelete && (
          <SidebarMenuQuestion
            heading={t("files.deleteHeading", { name: menu.node.name })}
            headingTitle={menu.node.fullPath}
            notes={[t(menu.node.isDir ? "files.deleteFolderNote" : "files.deleteNote")]}
            confirmLabel={t("files.delete")}
            cancelLabel={t("sidebar.cancel")}
            sheet={mobile}
            onConfirm={() => {
              const { node } = menu;
              setMenu(null);
              deleteNode(node);
            }}
            onCancel={() => setMenu((current) => (current ? { ...current, askDelete: false } : current))}
          />
        )}
      </SidebarMenu>
    </div>
    </FileManageContext.Provider>
  );
});

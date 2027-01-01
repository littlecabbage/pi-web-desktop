import { apiFetch as fetch, readJsonOrThrow } from "@pi-web-desktop/component-sdk/client";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useBackToClose } from "@pi-web-desktop/component-sdk/useBackToClose";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { errorMessage } from "@pi-web-desktop/contracts/errors";
import { Button, Dialog, DialogBackdrop, DialogPopup, DialogPortal, Input } from "@pi-web-desktop/ui/ui";

interface DirectoryEntry {
  name: string;
  path: string;
}

interface BrowseResponse {
  path?: string;
  parentPath?: string | null;
  directories?: DirectoryEntry[];
  drives?: DirectoryEntry[];
  error?: string;
}

interface CreateDirectoryResponse {
  success?: boolean;
  path?: string;
  error?: string;
}

async function loadDirectories(directory?: string): Promise<BrowseResponse> {
  const query = directory ? `?path=${encodeURIComponent(directory)}` : "";
  const response = await fetch(`/api/cwd/browse${query}`);
  const data = await readJsonOrThrow<BrowseResponse>(response);
  return data;
}

async function createDirectory(parentPath: string, name: string): Promise<string> {
  const response = await fetch("/api/cwd/browse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: parentPath, name }),
  });
  const data = await readJsonOrThrow<CreateDirectoryResponse>(response);
  if (!data.path) throw new Error(`HTTP ${response.status}`);
  return data.path;
}

function FolderIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
      <path d="M1.5 3h4l1.5 2h7.5v7.5h-13z" />
    </svg>
  );
}

function DriveIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M2 9h12" />
      <circle cx="11.5" cy="11" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

function isWindowsDriveRoot(directory: string): boolean {
  return /^[a-zA-Z]:[\\/]?$/.test(directory);
}

interface Props {
  onCancel: () => void;
  onSelect: (path: string) => void;
  initialPath?: string;
  busy?: boolean;
  error?: string | null;
}

export function DirectoryPicker({ onCancel, onSelect, initialPath, busy = false, error }: Props) {
  const { t } = useI18n();
  const [currentPath, setCurrentPath] = useState("");
  const [parentDirectory, setParentDirectory] = useState<string | null>(null);
  const [pathInput, setPathInput] = useState(initialPath ?? "");
  const [directories, setDirectories] = useState<DirectoryEntry[]>([]);
  const [drives, setDrives] = useState<DirectoryEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [directoryName, setDirectoryName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const pathInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(false);
  // Each listing is numbered, and only the newest one's answer applies: an
  // earlier one answering late (dev's StrictMode opens with two) neither lists
  // over it nor ends its loading.
  const browseRef = useRef(0);
  // Counts edits of the path field. A listing that answers after the person
  // typed shows its folder but keeps their text, which Select then browses.
  const editRef = useRef(0);

  // Resolves to the listed folder's path, or null when it could not be listed
  // or a newer listing took its place.
  const navigateTo = useCallback(async (directory?: string): Promise<string | null> => {
    const browse = ++browseRef.current;
    const edit = editRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await loadDirectories(directory);
      if (browse !== browseRef.current) return null;
      const nextPath = data.path ?? directory ?? "/";
      setCurrentPath(nextPath);
      setParentDirectory(data.parentPath ?? null);
      if (edit === editRef.current) setPathInput(nextPath);
      setDirectories(data.directories ?? []);
      setDrives(data.drives ?? null);
      return nextPath;
    } catch (cause) {
      if (browse === browseRef.current) setLoadError(errorMessage(cause));
      return null;
    } finally {
      if (browse === browseRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void navigateTo(initialPath || undefined);
  }, [initialPath, navigateTo]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Select and Go are disabled while they check, which drops focus to the page,
  // where Escape stops the running agent instead of closing the picker. A
  // refusal puts focus back in the field, to retype or dismiss.
  useEffect(() => {
    if (loadError || error) pathInputRef.current?.focus();
  }, [loadError, error]);

  const handlePathSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const candidate = pathInput.trim();
    if (candidate) void navigateTo(candidate);
  };

  const closeCreateDialog = () => {
    if (creating) return;
    setCreateOpen(false);
    setDirectoryName("");
    setCreateError(null);
  };

  // Open the new directory rather than selecting it, so "Select this folder" stays the
  // picker's only commit point and nested folders can be created the same way.
  const handleCreateDirectory = async () => {
    const name = directoryName.trim();
    if (!currentPath || !name || creating) return;

    setCreating(true);
    setCreateError(null);
    try {
      const createdPath = await createDirectory(currentPath, name);
      setCreateOpen(false);
      setDirectoryName("");
      await navigateTo(createdPath);
    } catch (cause) {
      setCreateError(errorMessage(cause));
    } finally {
      setCreating(false);
    }
  };

  // A typed path that is not the listed folder needs no Go first: Select browses
  // it, as Go does, and selects the browse route's realpath, so one folder is
  // one cwd however it was typed (case, a link, `..`, a trailing slash), like
  // pi's process.cwd(). A path that cannot be listed shows Go's error here.
  // "New directory" still waits for the list, which is where it creates.
  const typedPath = pathInput.trim();
  const hasUncommittedPath = typedPath !== currentPath;
  const canSelect = Boolean(typedPath) && !busy && !loading;
  const canCreate = Boolean(currentPath) && !hasUncommittedPath && !busy && !loading;
  const canNavigateUp = Boolean(parentDirectory) || isWindowsDriveRoot(currentPath);

  const handleSelect = async () => {
    const path = hasUncommittedPath ? await navigateTo(typedPath) : currentPath;
    // Cancelled while it browsed: nothing is selected.
    if (path && mountedRef.current) onSelect(path);
  };

  // Android's Back closes what is on top, before the drawer under it.
  useBackToClose(!busy, onCancel);
  useBackToClose(createOpen && !creating, closeCreateDialog);

  return (
    <Dialog
      open
      disablePointerDismissal={busy}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onCancel();
      }}
    >
      <DialogPortal>
        <DialogBackdrop className="directory-picker-backdrop z-[1000] bg-black/35" />
        <DialogPopup
          aria-label={t("directoryPicker.selectDirectory")}
          viewportClassName="z-[1000] p-2"
          onKeyDown={(event) => {
            if (event.key === "Escape") event.stopPropagation();
          }}
          className="directory-picker-panel flex h-[min(620px,calc(100dvh-16px))] max-h-[calc(100dvh-16px)] w-[520px] max-w-[calc(100vw-16px)] flex-col overflow-hidden rounded-[10px] border border-border bg-background shadow-[0_8px_32px_rgba(0,0,0,0.18)]"
        >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-[18px] py-3">
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-bold text-foreground">{t("directoryPicker.selectDirectory")}</div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onCancel}
            disabled={busy}
            title={t("i18n.close")}
            aria-label={t("i18n.close")}
            className="h-7 w-7 text-lg leading-none text-muted-foreground"
          >
            ×
          </Button>
        </div>

        <form onSubmit={handlePathSubmit} style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0, padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>
          <Button variant="secondary" size="icon" className="directory-picker-back h-9 w-9 shrink-0" onClick={() => void navigateTo(parentDirectory ?? undefined)} disabled={loading || !canNavigateUp} title={t("directoryPicker.goToParent")} aria-label={t("directoryPicker.goToParent")}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m18 15-6-6-6 6" />
            </svg>
          </Button>
          <label htmlFor="directory-path" className="sr-only">
            {t("directoryPicker.directoryPath")}
          </label>
          <Input
            ref={pathInputRef}
            className="directory-picker-path h-9 flex-1 bg-bg-panel font-mono text-xs"
            id="directory-path"
            type="text"
            value={pathInput}
            placeholder={t("directoryPicker.pathPlaceholder")}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              editRef.current += 1;
              setPathInput(event.target.value);
              setLoadError(null);
            }}
          />
          <Button
            variant="secondary"
            className="directory-picker-action h-9 min-w-[58px] px-3"
            type="submit"
            disabled={loading || !pathInput.trim()}
            title={t("directoryPicker.goToDirectory")}
          >
            {t("directoryPicker.go")}
          </Button>
        </form>

        <div className="directory-picker-list" style={{ flex: 1, minHeight: 0, overflow: "auto", padding: "8px 10px" }}>
          {loading ? (
            <div style={{ padding: 8, color: "var(--text-dim)", fontSize: 11 }}>{t("directoryPicker.loadingDirectories")}</div>
          ) : drives !== null ? (
            <>
              {drives.length > 0 ? (
                drives.map((drive) => (
                  <button
                    key={drive.path}
                    className="directory-picker-entry"
                    type="button"
                    onClick={() => void navigateTo(drive.path)}
                    title={drive.path}
                    style={{ width: "100%", minHeight: 34, display: "flex", alignItems: "center", gap: 7, padding: "6px 8px", border: 0, borderRadius: 5, background: "none", color: "var(--text-muted)", cursor: "pointer", textAlign: "left", fontFamily: "var(--font-mono)", fontSize: 11 }}
                  >
                    <DriveIcon />
                    <span>{drive.name}</span>
                  </button>
                ))
              ) : (
                <div style={{ padding: 8, color: "var(--text-dim)", fontSize: 11 }}>{t("directoryPicker.noDrives")}</div>
              )}
            </>
          ) : directories.length > 0 ? (
            directories.map((entry) => (
              <button
                key={entry.path}
                className="directory-picker-entry"
                type="button"
                onClick={() => void navigateTo(entry.path)}
                title={entry.path}
                style={{ width: "100%", minHeight: 30, display: "flex", alignItems: "center", gap: 7, padding: "5px 8px", border: 0, borderRadius: 5, background: "none", color: "var(--text-muted)", cursor: "pointer", textAlign: "left", fontFamily: "var(--font-mono)", fontSize: 11 }}
              >
                <FolderIcon />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{entry.name}</span>
              </button>
            ))
          ) : (
            <div style={{ padding: 8, color: "var(--text-dim)", fontSize: 11 }}>{t("directoryPicker.noSubdirectories")}</div>
          )}
          {(loadError || error) && <div style={{ padding: "8px", color: "var(--danger)", fontSize: 11 }}>{loadError ?? error}</div>}
        </div>

        <div className="directory-picker-footer" style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 10, flexShrink: 0, padding: "10px 18px", borderTop: "1px solid var(--border)" }}>
          <Button
            variant="secondary"
            className="directory-picker-action mr-auto px-4 text-[13px]"
            onClick={() => {
              setCreateOpen(true);
              setCreateError(null);
            }}
            disabled={!canCreate}
          >
            {t("directoryPicker.newDirectory")}
          </Button>
          <Button variant="secondary" className="directory-picker-action px-4 text-[13px]" onClick={onCancel} disabled={busy}>
            {t("i18n.cancel")}
          </Button>
          <Button
            className="directory-picker-action px-4 text-[13px] font-semibold"
            onClick={() => void handleSelect()}
            disabled={!canSelect}
            title={hasUncommittedPath && typedPath ? t("directoryPicker.selectTypedPath", { path: typedPath }) : t("directoryPicker.selectCurrentDirectory")}
          >
            {busy ? t("i18n.checking") : t("directoryPicker.selectThisFolder")}
          </Button>
        </div>

        <Dialog
          open={createOpen}
          disablePointerDismissal={creating}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) closeCreateDialog();
          }}
        >
          <DialogPortal>
            <DialogBackdrop className="z-[1010] bg-black/35" />
            <DialogPopup
              aria-label={t("directoryPicker.createDirectory")}
              viewportClassName="z-[1010] p-3"
              onKeyDown={(event) => {
                event.stopPropagation();
              }}
              className="w-[400px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[10px] border border-border bg-background shadow-[0_8px_32px_rgba(0,0,0,0.18)]"
            >
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void handleCreateDirectory();
              }}
            >
              <div className="border-b border-border px-[18px] py-3 text-[15px] font-bold text-foreground">
                {t("directoryPicker.createDirectory")}
              </div>
              <div className="px-[18px] py-3">
                <label htmlFor="new-directory-name" className="mb-1.5 block text-[11px] text-muted-foreground">
                  {t("directoryPicker.directoryName")}
                </label>
                <Input
                  id="new-directory-name"
                  value={directoryName}
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t("directoryPicker.directoryNamePlaceholder")}
                  onChange={(event) => {
                    setDirectoryName(event.target.value);
                    setCreateError(null);
                  }}
                  disabled={creating}
                  className="directory-picker-path h-9 w-full bg-bg-panel font-mono text-xs"
                />
                {createError && <div className="mt-[7px] text-[11px] leading-[1.35] text-danger">{createError}</div>}
                <div className="mt-2.5 flex gap-1.5">
                  <Button
                    className="directory-picker-action flex-1 px-4 text-[13px] font-semibold"
                    type="submit"
                    disabled={creating || !directoryName.trim()}
                  >
                    {creating ? t("directoryPicker.creating") : t("directoryPicker.create")}
                  </Button>
                  <Button
                    variant="secondary"
                    className="directory-picker-action flex-1 px-4 text-[13px]"
                    onClick={closeCreateDialog}
                    disabled={creating}
                  >
                    {t("i18n.cancel")}
                  </Button>
                </div>
              </div>
            </form>
            </DialogPopup>
          </DialogPortal>
        </Dialog>
        </DialogPopup>
      </DialogPortal>
    </Dialog>
  );
}

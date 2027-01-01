import { useState } from "react";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { Button, Input } from "@pi-web-desktop/ui/ui";

/**
 * A worktree menu's "New worktree…" body (apps/web/src/workspace/projects/ProjectWorktreePicker.tsx,
 * in the files tab and the bar above a fresh composer): a branch name and
 * Create. On a phone the sheet brings its own Cancel and title; in the files
 * tab's classic menu it shows under the list, as on main.
 */
export function WorktreeCreateForm({
  busy,
  error,
  showCancel,
  onCreate,
  onCancel,
}: {
  busy: boolean;
  error: string | null;
  showCancel: boolean;
  onCreate: (branch: string) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [branch, setBranch] = useState("");
  const trimmed = branch.trim();
  const submit = () => {
    if (trimmed && !busy) onCreate(trimmed);
  };
  return (
    <div className="sidebar-worktree-form">
      <Input
        className="sidebar-worktree-input h-7 bg-bg-panel font-mono text-xs"
        data-sidebar-menu-autofocus=""
        value={branch}
        readOnly={busy}
        placeholder={t("sidebar.branchName")}
        aria-label={t("sidebar.branchName")}
        onChange={(event) => setBranch(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing || event.keyCode === 229) return;
          event.preventDefault();
          submit();
        }}
      />
      <div className="sidebar-worktree-form-buttons">
        <Button size="sm" className="sidebar-worktree-create flex-1" disabled={busy || !trimmed} onClick={submit}>
          {busy ? t("sidebar.creating") : t("sidebar.create")}
        </Button>
        {showCancel && (
          <Button variant="secondary" size="sm" className="sidebar-worktree-cancel" onClick={onCancel}>
            {t("sidebar.cancel")}
          </Button>
        )}
      </div>
      {error && <div className="sidebar-worktree-error" role="alert">{error}</div>}
    </div>
  );
}

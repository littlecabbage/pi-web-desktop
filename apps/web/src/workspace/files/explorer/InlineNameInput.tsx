import { useContext, useEffect, useRef } from "react";
import { Input } from "@pi-web-desktop/ui/ui";
import { FileChevron } from "./FileTreeRows";
import { FolderIcon } from "@pi-web-desktop/ui/FileIcons";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { FileManageContext } from "./file-management";

export function InlineNameInput({
  initial,
  isDir,
  onSubmit,
  onCancel,
}: {
  initial: string;
  isDir: boolean;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef(false);
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    // The name without its extension, as Finder and VS Code select it.
    const dot = isDir ? -1 : initial.lastIndexOf(".");
    input.setSelectionRange(0, dot > 0 ? dot : initial.length);
  }, [initial, isDir]);
  const finish = (submit: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    const name = inputRef.current?.value.trim() ?? "";
    if (submit && name && name !== initial) onSubmit(name);
    else onCancel();
  };
  return (
    <Input
      ref={inputRef}
      aria-label={t(initial ? "files.rename" : "files.newFolder")}
      defaultValue={initial}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key !== "Enter" && event.key !== "Escape") return;
        event.preventDefault();
        finish(event.key === "Enter");
        event.currentTarget.closest<HTMLElement>('[role="treeitem"]')?.focus();
      }}
      onBlur={() => finish(true)}
      spellCheck={false}
      className="file-tree-rename"
    />
  );
}

/** The row a new folder is named in, at the top of its parent's entries. */
export function NewFolderRow({ directory, depth }: { directory: string; depth: number }) {
  const manage = useContext(FileManageContext);
  if (!manage || manage.creatingIn !== directory) return null;
  return (
    <div className="workspace-nav-row gap-1 pr-2" style={{ paddingInlineStart: 8 + depth * 14 }}>
      <FileChevron />
      <span className="flex shrink-0 items-center"><FolderIcon size={14} open={false} /></span>
      <InlineNameInput
        initial=""
        isDir
        onSubmit={(name) => manage.submitCreateFolder(directory, name)}
        onCancel={manage.cancelEdit}
      />
    </div>
  );
}

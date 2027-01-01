import { lastPathSeparator } from "@pi-web-desktop/component-sdk/at-path";
import { FolderIcon, getFileIcon } from "@pi-web-desktop/ui/FileIcons";
import type { Props } from "../composer-types";
import type { useComposerControls } from "../useComposerControls";
import type { useCompletionState } from "../useCompletionState";
import type { useMentionCompletion } from "../useMentionCompletion";

export function FileMentionMenu({ props, controls, completion, mentions }: {
  props: Props;
  controls: ReturnType<typeof useComposerControls>;
  completion: ReturnType<typeof useCompletionState>;
  mentions: ReturnType<typeof useMentionCompletion>;
}) {
  const { extensionUiOpen = false, cwd } = props;
  const { t } = controls;
  const { atQuery, atMenuMaxHeight, fileIndex, fileIndexLoading, atMenuRef, atItemRefs } = completion;
  const {
    atPathQuery, needsServerSearch, serverResultInUse, pathListing, atMatches, atMatchCount,
    atMatchCountCapped, atMenuOpen, atActiveIndex, setAtActiveIndex, applyAtCompletion,
  } = mentions;
  return (
    <>
      {atMenuOpen && atQuery !== null && !extensionUiOpen && (() => {
        // Provisional rows stand in while a listing loads; only a prefix
        // that names a new directory, or nothing at all, waits.
        const indexLoading = atPathQuery !== null
          ? pathListing.loading && !pathListing.failed && atMatches.length === 0
          : fileIndexLoading && (!fileIndex || fileIndex.cwd !== cwd);
         const matchCountLabel = atMatchCountCapped
           ? t("chat.manyMatches", { count: atMatchCount })
           : atMatchCount === 1 ? t("chat.match") : t("chat.matches", { count: atMatchCount });
        // With a truncated index, local results are provisional — the
        // debounced server search over the full listing replaces them.
        const truncatedHint = atPathQuery === null && fileIndex?.truncated && !serverResultInUse
           ? (atQuery.query ? t("chat.searchingAll") : t("chat.indexTruncated"))
          : "";
        return (
          <div
            ref={atMenuRef}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: "calc(100% + 8px)",
              zIndex: 120,
              background: "var(--bg)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              boxShadow: "0 -6px 20px rgba(0,0,0,0.12)",
              overflow: "hidden",
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              maxHeight: atMenuMaxHeight === null
                ? "min(48vh, 400px)"
                : `min(48vh, 400px, ${atMenuMaxHeight}px)`,
            }}
          >
            <div
              style={{
                padding: "8px 10px",
                borderBottom: "1px solid var(--border)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                fontSize: 11,
                color: "var(--text-dim)",
                flexShrink: 0,
              }}
            >
              <span>
                {indexLoading
                   ? t("chat.loadingFiles")
                   : t("chat.files", { label: matchCountLabel, hint: truncatedHint })}
              </span>
               <span style={{ fontFamily: "var(--font-mono)" }}>{t("chat.tabEnter")}</span>
            </div>
            <div style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", padding: 4 }}>
              {!indexLoading && atMatches.length === 0 ? (
                <div style={{ padding: "6px 8px", fontSize: 12, color: "var(--text-dim)" }}>
                   {needsServerSearch && !serverResultInUse ? t("chat.searching") : t("chat.noMatchingFiles")}
                </div>
              ) : (
                atMatches.map((entry, index) => {
                  const active = index === atActiveIndex;
                  const name = entry.path.slice(lastPathSeparator(entry.path) + 1) || entry.path;
                  const dirPrefix = entry.path.slice(0, entry.path.length - name.length);
                  return (
                    <button
                      key={`${entry.isDir ? "d" : "f"}:${entry.path}`}
                      ref={(node) => {
                        atItemRefs.current[index] = node;
                      }}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        applyAtCompletion(entry);
                      }}
                      onMouseEnter={() => setAtActiveIndex(index)}
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "6px 8px",
                        border: "none",
                        borderRadius: 6,
                        background: active ? "var(--bg-selected)" : "none",
                        color: "var(--text)",
                        cursor: "pointer",
                        textAlign: "left",
                        fontSize: 12.5,
                        fontFamily: "var(--font-mono)",
                      }}
                    >
                      <span style={{ flexShrink: 0, display: "flex", alignItems: "center" }}>
                        {entry.isDir ? <FolderIcon size={14} /> : getFileIcon(name, 14)}
                      </span>
                      <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {dirPrefix && <span style={{ color: "var(--text-dim)" }}>{dirPrefix}</span>}
                        {name}
                        {entry.isDir && <span style={{ color: "var(--text-dim)" }}>/</span>}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        );
      })()}
    </>
  );
}

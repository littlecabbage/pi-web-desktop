import { referenceTitle } from "@web/storage/session-reference-target";
import { ImagePreview } from "@web/content/ImagePreview";
import type { useComposerControls } from "./useComposerControls";
import type { useComposerDraft } from "./useComposerDraft";
import type { useComposerAttachments } from "./useComposerAttachments";

export function ComposerAttachments({ controls, draft, media }: {
  controls: ReturnType<typeof useComposerControls>;
  draft: ReturnType<typeof useComposerDraft>;
  media: ReturnType<typeof useComposerAttachments>;
}) {
  const { t } = controls;
  const { attachedImages, attachedReferences } = draft;
  const { removeImage, removeSessionReference, referenceTooltip } = media;
  return (
    <>
      {/* Quoted sessions: chips beside the attachments, removed with the × */}
      {attachedReferences.length > 0 && (
        <div style={{ display: "flex", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
          {attachedReferences.map((reference) => (
            <span
              key={reference.id}
              title={referenceTooltip(reference)}
              style={{
                display: "flex", alignItems: "center", gap: 4,
                maxWidth: 260, padding: "3px 4px 3px 7px",
                border: "1px solid rgba(59,130,246,0.28)", borderRadius: 6,
                background: "color-mix(in srgb, var(--accent) 8%, var(--bg-panel))",
                color: "var(--text)", fontSize: 12,
              }}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, color: "var(--accent)" }} aria-hidden="true">
                <path d="M8 8h8M8 12h8M8 16h5" /><rect x="4" y="4" width="16" height="16" rx="2" />
              </svg>
              <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {referenceTitle(reference)}
              </span>
              <button
                type="button"
                onClick={() => removeSessionReference(reference.id)}
                aria-label={t("chat.removeReference")}
                title={t("chat.removeReference")}
                style={{
                  display: "flex", alignItems: "center", justifyContent: "center",
                  width: 16, height: 16, flexShrink: 0, padding: 0,
                  border: "none", borderRadius: 4, background: "none",
                  color: "var(--text-dim)", cursor: "pointer",
                }}
              >
                <svg width="8" height="8" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                  <line x1="1" y1="1" x2="7" y2="7" /><line x1="7" y1="1" x2="1" y2="7" />
                </svg>
              </button>
            </span>
          ))}
        </div>
      )}
      {/* Image previews */}
      {attachedImages.length > 0 && (
        <div style={{ display: "flex", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
          {attachedImages.map((img, i) => (
            <div key={i} style={{ position: "relative", flexShrink: 0 }}>
              <ImagePreview key={img.previewUrl} src={img.previewUrl}>
                <img
                  src={img.previewUrl}
                  alt=""
                  style={{ width: 56, height: 56, objectFit: "cover", borderRadius: 6, border: "1px solid var(--border)", display: "block" }}
                />
              </ImagePreview>
              <button
                type="button"
                onClick={() => removeImage(i)}
                style={{
                  position: "absolute", top: -4, right: -4,
                  width: 16, height: 16, borderRadius: "50%",
                  background: "var(--bg-panel)", border: "1px solid var(--border)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  cursor: "pointer", padding: 0, color: "var(--text-muted)",
                }}
              >
                <svg width="8" height="8" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                  <line x1="1" y1="1" x2="7" y2="7" /><line x1="7" y1="1" x2="1" y2="7" />
                </svg>
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

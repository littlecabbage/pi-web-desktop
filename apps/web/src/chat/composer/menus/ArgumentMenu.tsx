import type { Props } from "../composer-types";
import { paletteShellStyle, paletteHeaderStyle, paletteCardStyle } from "./palette-style";
import type { useComposerControls } from "../useComposerControls";
import type { useCompletionState } from "../useCompletionState";
import type { useComposerSubmit } from "../useComposerSubmit";
import type { useComposerActions } from "../useComposerActions";

export function ArgumentMenu({ props, controls, completion, submission, actions }: {
  props: Props;
  controls: ReturnType<typeof useComposerControls>;
  completion: ReturnType<typeof useCompletionState>;
  submission: ReturnType<typeof useComposerSubmit>;
  actions: ReturnType<typeof useComposerActions>;
}) {
  const { extensionUiOpen = false } = props;
  const { t } = controls;
  const {
    argumentCompletions, argumentCompletionIndex, setArgumentCompletionIndex, argumentCompletionMaxHeight,
    argumentCompletionItemRefs, argumentCompletionMenuRef, argumentCompletionVisible,
  } = completion;
  const { slashCommandCountLabel } = submission;
  const { applyArgumentCompletion } = actions;
  return (
    <>
      {argumentCompletionVisible && !extensionUiOpen && (
        <div ref={argumentCompletionMenuRef} role="listbox" aria-label={t("chat.slashCommands", { label: slashCommandCountLabel })} style={{ ...paletteShellStyle(argumentCompletionMaxHeight === null ? "min(48vh, 360px)" : `min(48vh, 360px, ${argumentCompletionMaxHeight}px)`), zIndex: 121 }}>
          <div style={paletteHeaderStyle()}>
            <span>{t("chat.slashCommands", { label: argumentCompletions.length === 1 ? t("chat.match") : t("chat.matches", { count: argumentCompletions.length }) })}</span>
            <span style={{ fontFamily: "var(--font-mono)" }}>{t("chat.tabEnter")}</span>
          </div>
          <div style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", padding: 8, display: "flex", flexDirection: "column", gap: 6 }}>
            {argumentCompletions.map((item, index) => (
              <button key={`${item.value}:${index}`} ref={(node) => { argumentCompletionItemRefs.current[index] = node; }} type="button" role="option" aria-selected={index === argumentCompletionIndex}
                onMouseDown={(event) => { event.preventDefault(); applyArgumentCompletion(item); }}
                onMouseEnter={() => setArgumentCompletionIndex(index)}
                style={paletteCardStyle(index === argumentCompletionIndex)}>
                <span style={{ fontSize: 13, overflowWrap: "anywhere", wordBreak: "break-word" }}>{item.label}</span>
                {item.description && <span style={{ color: "var(--text-dim)", fontSize: 11, lineHeight: 1.35 }}>{item.description}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

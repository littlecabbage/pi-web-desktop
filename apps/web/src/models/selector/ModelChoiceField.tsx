import { useEffect, useId, useState } from "react";
import { ModelSelector } from "@web/models/selector/ModelSelector";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { listenForStackedDialogEscape } from "@web/platform/stacked-dialog";
import type { ModelChoiceProps } from "@pi-web-desktop/component-sdk/web";
import { personalizationLabels } from "./personalization-labels";
import styles from "./ModelChoiceField.module.css";

type Description = Pick<ModelChoiceProps, "label" | "description" | "tip">;

function ModelDescription({ label, description, tip }: Description) {
  const tipId = useId();
  const [anchor, setAnchor] = useState<number | null>(null);
  const show = (button: HTMLButtonElement) => setAnchor(button.offsetLeft + button.offsetWidth / 2);
  useEffect(() => {
    if (anchor !== null) return listenForStackedDialogEscape(document, () => setAnchor(null));
  }, [anchor]);

  return (
    <div className={styles.description}>
      <div className={styles.label}>
        {label}
        {tip && <button
          type="button" className={styles.info} aria-label={tip.help} aria-describedby={tipId}
          onPointerEnter={(e) => { if (e.pointerType === "mouse") show(e.currentTarget); }}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setAnchor(null); }}
          onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) show(e.currentTarget); }}
          onBlur={() => setAnchor(null)}
          onClick={(e) => {
            e.currentTarget.focus();
            if (anchor === null) show(e.currentTarget);
            else setAnchor(null);
          }}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <circle cx="8" cy="8" r="7" /><path d="M8 7.5v4M8 4.5v.3" strokeLinecap="round" />
          </svg>
        </button>}
      </div>
      <p className="settings-general-description">{description}</p>
      {tip && <div id={tipId} role="tooltip" className={styles.tooltip} hidden={anchor === null}>
        <span style={{ left: anchor ?? 0 }} />{tip.info}
      </div>}
    </div>
  );
}

export function ModelChoiceField({
  options, loading, failed, value, onChange, unavailable, saveError, ...description
}: ModelChoiceProps) {
  const { locale, t } = useI18n();
  const invalid = value === "invalid";
  const choice = invalid ? null : value;
  const missing = choice && !loading && !options.some(
    (option) => option.provider === choice.provider && option.modelId === choice.id,
  );
  const error = saveError ?? ((invalid || (missing && !failed)) && unavailable);

  return (
    <>
      <div className={`settings-chat-option ${styles.row}`}>
        <ModelDescription {...description} />
        <ModelSelector
          variant="field" placement="auto" ariaLabel={description.label}
          options={options} disabled={loading}
          value={choice && { provider: choice.provider, modelId: choice.id }}
          emptyLabel={loading ? t("agents.modelsLoading") : personalizationLabels[locale].follow}
          selectedLabel={invalid ? t("chat.selectModel") : missing ? `${choice.provider}/${choice.id}` : undefined}
          onChange={(provider, id) => onChange({ provider, id })} onClear={() => onChange(null)}
        />
      </div>
      {error && <p className="settings-general-error" role="alert">{error}</p>}
    </>
  );
}

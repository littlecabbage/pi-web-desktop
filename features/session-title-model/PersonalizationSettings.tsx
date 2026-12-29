"use client";

import { useEffect, useId, useState } from "react";
import { ModelSelector } from "@/components/ModelSelector";
import { useDebouncedQuery } from "@/hooks/useDebouncedQuery";
import { useI18n } from "@/hooks/useI18n";
import type { EnabledModelsView } from "@/lib/enabled-models";
import type { ModelsData } from "@/lib/models-cache";
import { listenForStackedDialogEscape } from "@/lib/stacked-dialog";
import { PromptModelSettings } from "../prompt-optimization/PromptModelSettings";
import { clearTitleModel, setTitleModel, useTitleModel } from "./client";
import { titleModelLabels } from "./labels";
import { modelOptions } from "./model";
import styles from "./settings.module.css";

function TitleModelDescription() {
  const { locale } = useI18n();
  const labels = titleModelLabels[locale];
  const tipId = useId();
  const [anchor, setAnchor] = useState<number | null>(null);
  const show = (button: HTMLButtonElement) => setAnchor(button.offsetLeft + button.offsetWidth / 2);
  useEffect(() => {
    if (anchor !== null) return listenForStackedDialogEscape(document, () => setAnchor(null));
  }, [anchor]);

  return (
    <div className={styles.description}>
      <div className={styles.label}>
        {labels.model}
        <button
          type="button" className={styles.info} aria-label={labels.help} aria-describedby={tipId}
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
        </button>
      </div>
      <p className="settings-general-description">{labels.scope}</p>
      <div id={tipId} role="tooltip" className={styles.tooltip} hidden={anchor === null}>
        <span style={{ left: anchor ?? 0 }} />{labels.info}
      </div>
    </div>
  );
}

export function PersonalizationSettings({ cwd }: { cwd: string | null }) {
  const { t, locale } = useI18n();
  const labels = titleModelLabels[locale];
  const choice = useTitleModel();
  const url = cwd ? `/api/models?cwd=${encodeURIComponent(cwd)}` : "/api/models/enabled";
  const [retry, setRetry] = useState(0);
  const { data, loading, failed } = useDebouncedQuery<ModelsData | EnabledModelsView>(retry ? url + "#" + retry : url, 0);
  const loadFailed = failed || !!data?.modelError;
  const options = modelOptions(data);
  const unavailable = choice && !loading && !options.some(
    (option) => option.provider === choice.provider && option.modelId === choice.id,
  );
  const error = loadFailed ? labels.loadError : unavailable && labels.unavailable;

  return (
    <div className="settings-general">
      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.chat")}</h3>
        <div className={`settings-chat-option ${styles.row}`}>
          <TitleModelDescription />
          <ModelSelector
            variant="field" placement="auto" ariaLabel={labels.model}
            options={options} disabled={loading}
            value={choice && { provider: choice.provider, modelId: choice.id }}
            emptyLabel={loading ? t("agents.modelsLoading") : labels.follow}
            selectedLabel={unavailable ? `${choice.provider}/${choice.id}` : undefined}
            onChange={setTitleModel} onClear={clearTitleModel}
          />
        </div>
        {error && <p className="settings-general-error" role="alert">{error} {loadFailed && (
          <button type="button" className="config-button config-button-small config-button-secondary" onClick={() => setRetry((n) => n + 1)}>{t("i18n.refresh")}</button>
        )}</p>}
      </section>
      <PromptModelSettings options={options} loading={loading} failed={loadFailed} />
    </div>
  );
}

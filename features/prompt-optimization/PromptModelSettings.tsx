"use client";

import { useState } from "react";
import { ModelSelector, type ModelSelectorOption } from "@/components/ModelSelector";
import { useI18n } from "@/hooks/useI18n";
import { titleModelLabels } from "../session-title-model/labels";
import styles from "../session-title-model/settings.module.css";
import { modes, type Mode, type ModelRef } from "./contract";
import { labels } from "./labels";
import { parsePreference, savePreference, usePreference } from "./preference";

interface Props {
  options: ModelSelectorOption[];
  loading: boolean;
  failed: boolean;
}

function ModeRow({ mode, options, loading, failed }: Props & { mode: Mode }) {
  const { locale, t } = useI18n();
  const copy = labels[locale];
  const model = parsePreference(usePreference(mode));
  const [saveError, setSaveError] = useState(false);
  const choose = (next: ModelRef | null) => setSaveError(!savePreference(mode, next));
  const invalid = model === "invalid";
  const choice = invalid ? null : model;
  const missing = choice && !loading && !options.some((m) => m.provider === choice.provider && m.modelId === choice.id);
  const error = saveError ? copy.saveError : (invalid || (missing && !failed)) && copy.unavailable;

  return (
    <div>
      <div className={`settings-chat-option ${styles.row}`}>
        <div className={styles.description}>
          <div className={styles.label}>{copy[mode]}</div>
          <p className="settings-general-description">{copy[`${mode}Hint`]}</p>
        </div>
        <ModelSelector
          variant="field" placement="auto" ariaLabel={copy[mode]}
          options={options} disabled={loading}
          value={choice && { provider: choice.provider, modelId: choice.id }}
          emptyLabel={loading ? t("agents.modelsLoading") : titleModelLabels[locale].follow}
          selectedLabel={invalid ? t("chat.selectModel") : missing ? `${choice.provider}/${choice.id}` : undefined}
          onChange={(provider, id) => choose({ provider, id })} onClear={() => choose(null)}
        />
      </div>
      {error && <p className="settings-general-error" role="alert">{error}</p>}
    </div>
  );
}

export function PromptModelSettings(props: Props) {
  const { locale } = useI18n();
  return (
    <section className="settings-general-section">
      <h3 className="settings-general-heading">{labels[locale].title}</h3>
      <div className="settings-chat-options">
        {modes.map((mode) => <ModeRow key={mode} mode={mode} {...props} />)}
      </div>
    </section>
  );
}

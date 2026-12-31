"use client";

import { useI18n } from "@/hooks/useI18n";
import { ModelChoiceField } from "@web/settings/ModelChoiceField";
import type { ModelOptions } from "@web/settings/model-options";
import { setTitleModel, useTitleModel } from "./client";
import { titleModelLabels } from "./labels";

export function TitleModelSettings(models: ModelOptions) {
  const { locale } = useI18n();
  const labels = titleModelLabels[locale];
  const choice = useTitleModel();
  return (
    <ModelChoiceField
      {...models} label={labels.model} description={labels.scope} tip={labels}
      value={choice} unavailable={labels.unavailable} onChange={setTitleModel}
    />
  );
}

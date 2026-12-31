"use client";

import { useState } from "react";
import { ComponentBoundary, useComponentSettings } from "../component-host/ComponentHost";
import { useDebouncedQuery } from "@/hooks/useDebouncedQuery";
import { useI18n } from "@/hooks/useI18n";
import type { EnabledModelsView } from "@/lib/enabled-models";
import type { ModelsData } from "@/lib/models-cache";
import { modelOptions } from "./model-options";
import { personalizationLabels } from "./personalization-labels";

export function PersonalizationSettings({ cwd }: { cwd: string | null }) {
  const { t, locale } = useI18n();
  const { slots } = useComponentSettings();
  const sections = slots.flatMap(({ id, contributions }) => contributions?.Personalization
    ? [{ id, ...contributions.Personalization }] : []).sort((a, b) => a.order - b.order);
  const url = cwd ? `/api/models?cwd=${encodeURIComponent(cwd)}` : "/api/models/enabled";
  const [retry, setRetry] = useState(0);
  const { data, loading, failed } = useDebouncedQuery<ModelsData | EnabledModelsView>(!sections.length ? null : retry ? url + "#" + retry : url, 0);
  const models = { options: modelOptions(data), loading, failed: failed || !!data?.modelError };

  return (
    <div className="settings-general">
      {models.failed && <p className="settings-general-error" role="alert">
        {personalizationLabels[locale].loadError}{" "}
        <button type="button" className="config-button config-button-small config-button-secondary" onClick={() => setRetry((n) => n + 1)}>{t("i18n.refresh")}</button>
      </p>}
      {sections.map(({ id, Section }) => (
        <ComponentBoundary key={id} id={id}><Section {...models} /></ComponentBoundary>
      ))}
    </div>
  );
}

import { useState } from "react";
import { Button } from "@pi-web-desktop/ui/ui";
import { ComponentBoundary, useComponentSettings } from "@web/component-host/ComponentHost";
import { useDebouncedQuery } from "@/hooks/useDebouncedQuery";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import type { EnabledModelsView } from "@pi-web-desktop/contracts/models";
import type { ModelsData } from "@pi-web-desktop/contracts/models";
import { ModelChoiceField } from "@web/models/selector/ModelChoiceField";
import { modelOptions } from "@web/models/selector/model-options";
import { personalizationLabels } from "@web/models/selector/personalization-labels";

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
        <Button variant="secondary" size="sm" onClick={() => setRetry((n) => n + 1)}>{t("i18n.refresh")}</Button>
      </p>}
      {sections.map(({ id, Section }) => (
        <ComponentBoundary key={id} id={id}><Section ModelChoiceField={ModelChoiceField} {...models} /></ComponentBoundary>
      ))}
    </div>
  );
}

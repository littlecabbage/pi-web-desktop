import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import type { PersonalizationProps } from "@pi-web-desktop/component-sdk/web";
import { setTitleModel, useTitleModel } from "./client";
import { titleModelLabels } from "./labels";

export function TitleModelSettings({ ModelChoiceField, ...models }: PersonalizationProps) {
  const { t, locale } = useI18n();
  const labels = titleModelLabels[locale];
  const choice = useTitleModel();
  return (
    <section className="settings-general-section">
      <h3 className="settings-general-heading">{t("settings.chat")}</h3>
      <ModelChoiceField
        {...models} label={labels.model} description={labels.scope} tip={labels}
        value={choice} unavailable={labels.unavailable} onChange={setTitleModel}
      />
    </section>
  );
}

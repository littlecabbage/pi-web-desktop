import { useState } from "react";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import type { PersonalizationProps } from "@pi-web-desktop/component-sdk/web";
import { modes, type Mode } from "../contract";
import { labels } from "./labels";
import { parsePreference, savePreference, usePreference } from "./preference";

function ModeRow({ mode, ModelChoiceField, ...models }: PersonalizationProps & { mode: Mode }) {
  const { locale } = useI18n();
  const copy = labels[locale];
  const model = parsePreference(usePreference(mode));
  const [saveError, setSaveError] = useState(false);
  return (
    <div>
      <ModelChoiceField
        {...models} label={copy[mode]} description={copy[`${mode}Hint`]}
        value={model} unavailable={copy.unavailable}
        saveError={saveError ? copy.saveError : undefined}
        onChange={(next) => setSaveError(!savePreference(mode, next))}
      />
    </div>
  );
}

export function PromptModelSettings(props: PersonalizationProps) {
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

"use client";

import { useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import { ModelChoiceField } from "@web/settings/ModelChoiceField";
import type { ModelOptions } from "@web/settings/model-options";
import { modes, type Mode } from "../contract";
import { labels } from "./labels";
import { parsePreference, savePreference, usePreference } from "./preference";

function ModeRow({ mode, ...models }: ModelOptions & { mode: Mode }) {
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

export function PromptModelSettings(props: ModelOptions) {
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

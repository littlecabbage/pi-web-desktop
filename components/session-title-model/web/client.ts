import { apiFetch as fetch, readJsonBody } from "@pi-web-desktop/component-sdk/client";
import { useCallback, useMemo } from "react";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { createStoredChoice } from "@pi-web-desktop/component-sdk/useStoredChoice";
import { parseModelRef, type ModelRef } from "@pi-web-desktop/contracts/model-choice";
import { readTitleChoice, TITLE_KEY } from "@pi-web-desktop/component-sdk/title-choice";
import { titleRequestOptions } from "../model";

const choice = createStoredChoice(TITLE_KEY, (raw) => raw ?? readTitleChoice(window.localStorage) ?? "", "");

export function setTitleModel(model: ModelRef | null) {
  choice.set(model ? JSON.stringify(model) : "");
}

export function useTitleModel() {
  const raw = choice.use();
  return useMemo(() => parseModelRef(raw), [raw]);
}

export function useRequestTitle() {
  const model = useTitleModel();
  const { t } = useI18n();
  return useCallback(async (sessionId: string, signal: AbortSignal) => {
    const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/auto-name`, { ...titleRequestOptions(model), signal });
    const body = await readJsonBody<{ title?: string; error?: string; code?: string }>(response);
    if (body.code === "TITLE_MODEL_UNAVAILABLE" && model) {
      throw new Error(t("agents.modelUnavailable", { model: model.id }));
    }
    if (!response.ok || !body.title) throw new Error(body.error || `HTTP ${response.status}`);
    return body.title.trim();
  }, [model, t]);
}

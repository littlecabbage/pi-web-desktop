import { useCallback, useMemo } from "react";
import { useI18n } from "@/hooks/useI18n";
import { createStoredChoice } from "@/hooks/useStoredChoice";
import { readJsonBody } from "@/lib/fetch-json";
import { parseTitleModel, titleRequestOptions } from "./model";
import { readTitleChoice } from "../migration/choices";
import { TITLE_KEY } from "../migration/storage";

const choice = createStoredChoice(TITLE_KEY, (raw) => raw ?? readTitleChoice(window.localStorage) ?? "", "");

export function setTitleModel(provider: string, id: string) {
  choice.set(JSON.stringify({ provider, id }));
}

export function clearTitleModel() {
  choice.set("");
}

export function useTitleModel() {
  const raw = choice.use();
  return useMemo(() => parseTitleModel(raw), [raw]);
}

export function useRequestTitle() {
  const model = useTitleModel();
  const { t } = useI18n();
  return useCallback(async (sessionId: string) => {
    const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/auto-name`, titleRequestOptions(model));
    const body = await readJsonBody<{ title?: string; error?: string; code?: string }>(response);
    if (body.code === "TITLE_MODEL_UNAVAILABLE" && model) {
      throw new Error(t("agents.modelUnavailable", { model: model.id }));
    }
    if (!response.ok || !body.title) throw new Error(body.error || `HTTP ${response.status}`);
    return body.title.trim();
  }, [model, t]);
}

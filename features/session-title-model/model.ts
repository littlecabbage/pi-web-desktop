import type { ModelSelectorOption } from "@/components/ModelSelector";
import type { EnabledModelsView } from "@/lib/enabled-models";
import { isRecord } from "@/lib/is-record";
import type { ModelsData } from "@/lib/models-cache";

export type TitleModel = { provider: string; id: string };

export function isTitleModel(value: unknown): value is TitleModel {
  return isRecord(value) && Object.keys(value).length === 2
    && typeof value.provider === "string" && !!value.provider.trim()
    && typeof value.id === "string" && !!value.id.trim();
}

// Projects can register extra providers. Without a project only the global list is available.
export function modelOptions(data: ModelsData | EnabledModelsView | null): ModelSelectorOption[] {
  if (!data) return [];
  if ("modelList" in data) return data.modelList.map(({ id, ...model }) => ({ ...model, modelId: id }));
  return data.providers.flatMap((provider) => provider.models
    .filter((model) => model.enabled)
    .map(({ id, name }) => ({ provider: provider.id, providerName: provider.name, modelId: id, name })));
}

export function parseTitleModel(raw: string): TitleModel | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return isTitleModel(value) ? value : null;
  } catch {
    return null;
  }
}

export function titleRequestOptions(model: TitleModel | null): RequestInit {
  if (!model) return { method: "POST" };
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model }) };
}

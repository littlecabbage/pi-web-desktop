import type { ModelSelectorOption } from "@web/models/selector/ModelSelector";
import type { EnabledModelsView } from "@pi-web-desktop/contracts/models";
import type { ModelsData } from "@pi-web-desktop/contracts/models";

// Projects can register extra providers. Without a project only the global list is available.
export function modelOptions(data: ModelsData | EnabledModelsView | null): ModelSelectorOption[] {
  if (!data) return [];
  if ("modelList" in data) return data.modelList.map(({ id, ...model }) => ({ ...model, modelId: id }));
  return data.providers.flatMap((provider) => provider.models
    .filter((model) => model.enabled)
    .map(({ id, name }) => ({ provider: provider.id, providerName: provider.name, modelId: id, name })));
}

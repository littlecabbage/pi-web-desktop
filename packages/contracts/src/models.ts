import type { ThinkingLevel } from "./thinking-levels.ts";

export interface ModelsData {
  models: Record<string, string>;
  modelList: { id: string; name: string; provider: string; providerName: string; input?: string[] }[];
  defaultModel: { provider: string; modelId: string } | null;
  /** Resolved thinking level a new session starts with when the user has not picked one. */
  defaultThinkingLevel: string | null;
  /** `defaultThinkingLevel` as saved in settings, which the reasoning selector's star marks. */
  savedDefaultThinkingLevel: string | null;
  thinkingLevels: Record<string, string[]>;
  thinkingLevelMaps: Record<string, Record<string, string | null>>;
  /** `provider/modelId` → thinking level pinned by an `enabledModels` `:level` suffix. */
  thinkingLevelPins: Record<string, string>;
  modelError?: string;
  /** Warnings from resolving the `enabledModels` scope (e.g. a pattern matched nothing). */
  modelScopeWarnings?: string[];
  /** True when enabledModels is active and restricting the model list. */
  isScoped?: boolean;
}

export interface ModelCatalogCost {
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
}

export type CompleteModelCatalogCost = Required<ModelCatalogCost>;

export interface ModelCatalogEntry {
  key: string;
  providerId: string;
  providerName: string;
  providerBaseUrl?: string;
  id: string;
  name: string;
  reasoning?: boolean;
  input?: string[];
  contextWindow?: number;
  maxTokens?: number;
  cost: ModelCatalogCost;
}

export interface ModelCatalogPreset {
  name?: string;
  reasoning?: boolean;
  input?: string[];
  contextWindow?: number;
  maxTokens?: number;
  cost?: CompleteModelCatalogCost;
}

export type ModelCatalogMatchMethod = "provider" | "base-url" | "consensus" | "none";

export type ModelCatalogPriceRecommendation =
  | {
      status: "reliable";
      method: Exclude<ModelCatalogMatchMethod, "none">;
      cost: CompleteModelCatalogCost;
      providerId?: string;
      providerName?: string;
      support: number;
      total: number;
    }
  | {
      status: "unreliable";
      reason: "no-exact-match" | "no-valid-price" | "insufficient-support" | "conflict";
      support: number;
      total: number;
    };

export interface ModelCatalogRecommendation {
  exactMatches: number;
  metadataMethod: ModelCatalogMatchMethod;
  matchedProviderId?: string;
  matchedProviderName?: string;
  preset: ModelCatalogPreset;
  price: ModelCatalogPriceRecommendation;
}

export interface EnabledModelsModelView {
  id: string;
  name: string;
  /** `provider/modelId`, the reference used by every edit. */
  ref: string;
  enabled: boolean;
  /** The context budget currently resolved by pi, including models.json overrides. */
  contextWindow?: number;
  /** Thinking level pinned by a `:level` pattern; read-only in pi-web. */
  thinkingPin?: string;
}

export interface EnabledModelsProviderView {
  id: string;
  name: string;
  /**
   * `builtin` covers pi's own providers and any provider an extension
   * registered; both own their model lists, so individual models can only be
   * hidden through `enabledModels`. `custom` providers come from models.json,
   * where a model can simply be deleted, so they are switched as a whole.
   */
  kind: "builtin" | "custom";
  enabledCount: number;
  models: EnabledModelsModelView[];
}

/** Payload of `GET`/`PUT /api/models/enabled`, shared with the browser. */
export interface EnabledModelsView {
  /** True when nothing narrows the model list. */
  allEnabled: boolean;
  patterns: string[] | null;
  /** Configured patterns that match no available model; every edit keeps them. */
  stalePatterns: string[];
  enabledTotal: number;
  availableTotal: number;
  providers: EnabledModelsProviderView[];
  /** Which settings file the effective value comes from. */
  scope: "global" | "project";
  /** That file's path, shortened for display, e.g. `~/.pi/agent/settings.json`. */
  settingsPath: string;
  /** False when project settings shadow the global value pi-web can write. */
  editable: boolean;
  modelError?: string;
}

export interface DiscoveredModel {
  id: string;
  name?: string;
  // Capabilities the upstream list publishes, as models.json fields (#856).
  reasoning?: true;
  thinkingLevelMap?: Partial<Record<Exclude<ThinkingLevel, "off">, string | null>>;
  input?: string[];
  contextWindow?: number;
  maxTokens?: number;
}

// Only fields whose meaning does not vary between gateways. `max_tokens` is
// left out: LiteLLM, for one, fills it with either the input or output limit.
// So is `pricing`: Vercel AI Gateway quotes `input` per token, Chutes quotes
// `prompt` per million.

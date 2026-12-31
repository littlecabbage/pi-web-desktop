import { getSupportedThinkingLevels } from "@earendil-works/pi-ai";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { Api, CacheRetention, Model } from "@earendil-works/pi-ai";

/**
 * Prompt caching for a request nothing will follow up on (a session title, a model test): none,
 * so no provider bills a cache write nobody reads.
 *
 * Except on a model that asks for session headers (`compat.sendSessionAffinityHeaders`): pi leaves
 * those out as well when caching is off, and some gateways refuse a request without them (#2358).
 */
export function oneShotCacheRetention(model: Model<Api>): CacheRetention {
  const compat = model.compat as { sendSessionAffinityHeaders?: boolean } | undefined;
  return compat?.sendSessionAffinityHeaders ? "short" : "none";
}

/**
 * For short one-shot requests, avoid extra latency and
 * tokens: use the cheapest level the model actually supports. Gemini rejects
 * "minimal" and its SDK emits that level when thinking is disabled, so it
 * skips to the next supported level instead.
 */
export function oneShotThinkingLevel(model: Model<Api>): ThinkingLevel {
  if (!model.reasoning) return "off";
  // getSupportedThinkingLevels lists levels in ascending cost order.
  const supported = getSupportedThinkingLevels(model);
  const rejectsMinimal = model.api === "google-generative-ai" || /gemini/i.test(model.id);
  const usable = rejectsMinimal ? supported.filter((level) => level !== "off" && level !== "minimal") : supported;
  return usable[0] ?? supported[0] ?? "off";
}

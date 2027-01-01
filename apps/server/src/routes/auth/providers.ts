import { buildApiKeyProviderList, buildOAuthProviderList } from "@pi-web-desktop/contracts/provider-listing";
import { collectProviderListingInputs } from "../../services/models/provider-listing-runtime.ts";
import { getModelRuntimeWithExtensions } from "@pi-web-desktop/pi-runtime/models/model-runtime";

// Providers that declare an OAuth login method, including anthropic
// (Claude Pro/Max) — see packages/contracts/src/provider-listing.ts (#309).
export async function GET() {
  const modelRuntime = await getModelRuntimeWithExtensions();
  const inputs = await collectProviderListingInputs(modelRuntime);
  const oauthProviders = buildOAuthProviderList(inputs);
  const apiKeyProviders = buildApiKeyProviderList(inputs);
  // Every runtime provider, not only those with a chat model: the Models
  // sidebar also labels a configured provider with no models (e.g. a
  // classifier-only built-in such as TypeSafe).
  const providerNames = Object.fromEntries(inputs.map((provider) => [provider.id, provider.name]));
  return Response.json({ providers: oauthProviders, oauthProviders, apiKeyProviders, providerNames });
}

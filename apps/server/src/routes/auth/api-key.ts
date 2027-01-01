import { LLAMA_CPP_PROVIDER_ID } from "@pi-web-desktop/contracts/provider-listing";
import { invalidateModelsCache } from "@pi-web-desktop/pi-runtime/models/models-cache";
import { removeStoredCredentialIfType, saveProviderApiKey } from "@pi-web-desktop/pi-runtime/models/credentials";
import { getModelRuntimeWithExtensions } from "@pi-web-desktop/pi-runtime/models/model-runtime";
import { refreshModelCatalogs } from "../../services/models/model-catalog-refresh.ts";
import { hasAvailableModel, saveProviderDefaultAfterAuth } from "@pi-web-desktop/pi-runtime/models/provider-default-model";

type Params = { params: Promise<{ provider: string }> };

// llama.cpp takes the router URL and an optional key through its own login.
export async function POST(req: Request, { params }: Params) {
  const { provider } = await params;
  try {
    const { apiKey = "", serverUrl } = await req.json() as { apiKey?: unknown; serverUrl?: unknown };
    const llama = provider === LLAMA_CPP_PROVIDER_ID;
    if (typeof apiKey !== "string" || (!llama && !apiKey.trim())) {
      return Response.json({ error: "apiKey is required" }, { status: 400 });
    }
    const routerUrl = llama && typeof serverUrl === "string" ? URL.parse(serverUrl) : null;
    if (llama && (!routerUrl || !["http:", "https:"].includes(routerUrl.protocol))) {
      return Response.json({ error: "Enter an http or https llama.cpp router URL" }, { status: 400 });
    }
    const modelRuntime = await getModelRuntimeWithExtensions();
    const hadModel = await hasAvailableModel(modelRuntime);
    await saveProviderApiKey(modelRuntime, provider, apiKey, routerUrl, req.signal);
    invalidateModelsCache();
    if (llama) {
      const catalog = await refreshModelCatalogs({ providers: [provider], signal: req.signal });
      return Response.json({ success: true, catalog });
    }
    // The shared runtime reads the key just stored on its next refresh.
    const defaultModel = await saveProviderDefaultAfterAuth(await getModelRuntimeWithExtensions(), provider, hadModel);
    if (defaultModel) invalidateModelsCache();
    return Response.json({ success: true, ...(defaultModel ? { defaultModel } : {}) });
  } catch (error) {
    return Response.json({ error: String(error) }, { status: 500 });
  }
}

// DELETE /api/auth/api-key/[provider] — removes stored API key
export async function DELETE(_req: Request, { params }: Params) {
  const { provider } = await params;
  try {
    const removal = await removeStoredCredentialIfType(provider, "api_key");
    if (removal.status === "type_mismatch") {
      return Response.json(
        { error: `${provider} is authenticated with OAuth, not an API key` },
        { status: 409 },
      );
    }
    invalidateModelsCache();
    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: String(error) }, { status: 500 });
  }
}

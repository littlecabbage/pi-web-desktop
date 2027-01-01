import { ModelsConfigReadError, readModelsConfig, writeModelsConfig } from "@pi-web-desktop/pi-runtime/models/models-config-store";
import { ContextWindowError, normalizeContextWindowOverrides } from "@pi-web-desktop/contracts/model-context";
import { checkProviderEntries, ProviderEntryError } from "@pi-web-desktop/contracts/model-provider-check";
import { checkImageMaxBytes, ImageMaxBytesError } from "@pi-web-desktop/contracts/model-image-limits";
import { checkSamplingParams, SamplingParamsError } from "@pi-web-desktop/contracts/model-sampling-params";

export async function GET() {
  try {
    return Response.json(readModelsConfig());
  } catch (error) {
    if (error instanceof ModelsConfigReadError) {
      return Response.json({ error: error.message }, { status: 422 });
    }
    return Response.json({ error: String(error) }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const body = await req.json() as Record<string, unknown>;
    const config = normalizeContextWindowOverrides(body);
    checkProviderEntries(config);
    checkImageMaxBytes(config);
    checkSamplingParams(config);
    writeModelsConfig(config);
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof ContextWindowError || error instanceof ProviderEntryError || error instanceof ImageMaxBytesError || error instanceof SamplingParamsError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof ModelsConfigReadError) {
      return Response.json({ error: error.message }, { status: 409 });
    }
    return Response.json({ error: String(error) }, { status: 500 });
  }
}

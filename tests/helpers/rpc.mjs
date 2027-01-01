import { join } from "node:path";
import { DefaultResourceLoader, ModelRuntime } from "@earendil-works/pi-coding-agent";

export async function createTestModelRuntime(agentDir, provider) {
  const runtime = await ModelRuntime.create({
    authPath: join(agentDir, "auth.json"),
    modelsPath: null,
    refreshOnCreate: false,
  });
  runtime.registerNativeProvider(provider);
  return runtime;
}

export async function loadTestResources(options) {
  const loader = new DefaultResourceLoader({
    ...options,
    noSkills: true,
    noPromptTemplates: true,
    noThemes: true,
    noContextFiles: true,
  });
  await loader.reload();
  return loader;
}

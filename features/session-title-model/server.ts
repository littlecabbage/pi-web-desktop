import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { withDeferredProviderModels } from "@/lib/deferred-provider-models";
import { refusal } from "@/lib/errors";
import { isRecord } from "@/lib/is-record";
import { createSettingsManagerForCwd } from "@/lib/model-runtime";
import { resolveVisibleModels } from "@/lib/model-scope";
import { generateSessionTitle } from "@/lib/session-title";
import { isModelRef, type ModelRef } from "@pi-web-desktop/contracts/model-choice";

export async function readTitleModelChoice(req: Request): Promise<ModelRef | undefined> {
  const text = await req.text();
  if (!text) return;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw refusal("Invalid JSON body", 400);
  }
  if (isRecord(body) && !Object.keys(body).length) return;
  if (isRecord(body) && isModelRef(body.model)) return body.model;
  throw refusal("Expected a title model with provider and id", 400);
}

export async function generateTitle(session: AgentSession, choice?: ModelRef) {
  if (!choice) return generateSessionTitle(session);
  const { provider, id } = choice;
  const runtime = session.modelRuntime;
  await runtime.refresh({ allowNetwork: false, providers: [provider], signal: AbortSignal.timeout(15_000) });
  const settings = createSettingsManagerForCwd(session.sessionManager.getCwd());
  // Match the picker's scope, but only a provider registered in this session may receive text.
  const { visible } = await resolveVisibleModels(withDeferredProviderModels(runtime), settings.getEnabledModels());
  const model = visible.some((m) => m.provider === provider && m.id === id) && runtime.getModel(provider, id);
  if (!model) {
    return Response.json({ error: "The selected title model is unavailable.", code: "TITLE_MODEL_UNAVAILABLE" }, { status: 400 });
  }
  return generateSessionTitle(session, model);
}

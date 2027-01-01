import { ModelRuntime } from "@earendil-works/pi-coding-agent";
import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { withDeferredProviderModels } from "@pi-web-desktop/pi-runtime/models/deferred-provider-models";
import { cwdAccessRefusal } from "../security/file-access.ts";
import { serializeByKey } from "@pi-web-desktop/core/config/key-serializer";
import { createSettingsManagerForCwd, getModelRuntimeForCwd } from "@pi-web-desktop/pi-runtime/models/model-runtime";
import { resolveVisibleModels } from "@pi-web-desktop/pi-runtime/models/model-scope";
import { oneShotCacheRetention, oneShotThinkingLevel } from "@pi-web-desktop/pi-runtime/models/one-shot-request";
import { realPathOrResolved, samePath } from "@pi-web-desktop/core/security/paths";
import { getLiveRpcSession } from "../services/agent/rpc-manager.ts";
import type { RunText, TextRequest } from "@pi-web-desktop/component-sdk/server";

const refreshQueue = Symbol.for("pi-web:component-model-refresh");

export async function prepareText(input: TextRequest, signal: AbortSignal): Promise<number | RunText> {
  const { cwd, sessionId, model: { provider, id } } = input;
  if (!isAbsolute(cwd) || !await stat(cwd).then((f) => f.isDirectory(), () => false)) return 400;
  if (await cwdAccessRefusal(cwd)) return 403;
  signal.throwIfAborted();
  const live = sessionId ? getLiveRpcSession(sessionId) : undefined;
  const settings = createSettingsManagerForCwd(cwd);
  let runtime: ModelRuntime;
  if (live) {
    if (!samePath(realPathOrResolved(live.cwd), realPathOrResolved(cwd))) return 403;
    await live.waitUntilReady();
    runtime = live.inner.modelRuntime as ModelRuntime;
    await serializeByKey(refreshQueue, live.sessionId, async () => {
      signal.throwIfAborted();
      await runtime.refresh({ allowNetwork: false, providers: [provider], signal });
    });
  } else {
    // A new Chat only session must not load project or global extensions.
    runtime = input.chatOnly ? await ModelRuntime.create({ signal }) : await getModelRuntimeForCwd(cwd, settings);
  }
  signal.throwIfAborted();
  const { visible } = await resolveVisibleModels(withDeferredProviderModels(runtime), settings.getEnabledModels());
  // A failed models.json load may leave a built-in model with the same ID but a different endpoint.
  if (runtime.getError()) return 422;
  // The selector can list deferred providers that cannot actually be called here.
  const model = visible.some((m) => m.provider === provider && m.id === id) && runtime.getModel(provider, id);
  if (!model) return 422;
  // Keep runtime, model configuration and credentials on the host side.
  return async function* (instruction, text) {
    signal.throwIfAborted();
    const level = oneShotThinkingLevel(model);
    const events = runtime.streamSimple(model, {
      systemPrompt: instruction,
      messages: [{ role: "user", content: [{ type: "text", text }], timestamp: Date.now() }],
    }, {
      sessionId: randomUUID(), signal, maxRetries: 0, cacheRetention: oneShotCacheRetention(model),
      ...(level !== "off" && { reasoning: level }),
    });
    for await (const event of events) {
      signal.throwIfAborted();
      if (event.type === "text_delta") yield { type: "delta", text: event.delta };
      if (event.type === "error") break;
      if (event.type === "done") {
        if (event.reason === "length") {
          yield { type: "truncated" };
          return;
        }
        if (event.reason !== "stop" || event.message.content.some(part => part.type === "toolCall")) break;
        const output = event.message.content.filter(part => part.type === "text").map(part => part.text).join("").trim();
        if (!output) break;
        yield { type: "done", text: output };
        return;
      }
    }
    yield { type: "failed" };
  };
}

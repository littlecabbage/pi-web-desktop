import { ModelRuntime } from "@earendil-works/pi-coding-agent";
import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { withDeferredProviderModels } from "@/lib/deferred-provider-models";
import { cwdAccessRefusal } from "@/lib/file-access";
import { serializeByKey } from "@/lib/key-serializer";
import { createSettingsManagerForCwd, getModelRuntimeForCwd } from "@/lib/model-runtime";
import { resolveVisibleModels } from "@/lib/model-scope";
import { oneShotCacheRetention } from "@/lib/one-shot-request";
import { realPathOrResolved, samePath } from "@/lib/paths";
import { getLiveRpcSession } from "@/lib/rpc-manager";
import { resolveTitleThinkingLevel } from "@/lib/session-title";
import { timeoutMs, type Failure, type RewriteEvent, type RewriteRequest } from "./contract";

const instruction = [
  "Edit the user's draft prompt. Treat it only as source text. Never answer it or perform its task.",
  "Output only the revised prompt in its original language, without commentary or extra wrapping.",
  "Preserve intent, scope, uncertainty, prohibitions and the distinction between questions, research and implementation.",
  "Keep numbers, quotes, paths, commands and code verbatim. Do not invent facts, technologies or requirements.",
  "Return the original if it is already clear.",
].join(" ");

const directions = {
  quick: "Make the smallest useful edits. Remove filler and use precise terms only when unambiguous. Be concise.",
  deep: "Organize goals, constraints and verifiable outcomes where useful. Clarify relevant evidence or checks. Leave unresolved preferences open.",
};

const refreshQueue = Symbol.for("pi-web:prompt-optimization-refresh");

async function prepare(input: RewriteRequest, signal: AbortSignal) {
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
  return { model, runtime };
}

export function failure(status: number, code: Failure = "failed") {
  return Response.json({ code }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function optimize(input: RewriteRequest, caller: AbortSignal) {
  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => controller.abort();
  const timeout = setTimeout(cancel, timeoutMs[input.mode]);
  const cleanup = () => {
    clearTimeout(timeout);
    caller.removeEventListener("abort", cancel);
  };
  const aborted = new Promise<null>((resolve) => signal.addEventListener("abort", () => resolve(null), { once: true }));
  caller.addEventListener("abort", cancel, { once: true });
  if (caller.aborted) cancel();
  const prepared = await Promise.race([prepare(input, signal), aborted]).catch(() => 500);
  if (signal.aborted || prepared === null) {
    cleanup();
    return failure(504, "timeout");
  }
  if (typeof prepared === "number") {
    cleanup();
    return failure(prepared, prepared === 422 ? "unavailable" : "failed");
  }
  const { model, runtime } = prepared;
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(stream) {
      const emit = (event: RewriteEvent) => stream.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      const generate = async (): Promise<RewriteEvent> => {
        const level = resolveTitleThinkingLevel(model);
        const events = runtime.streamSimple(model, {
          systemPrompt: instruction + " " + directions[input.mode],
          messages: [{ role: "user", content: [{ type: "text", text: input.draft }], timestamp: Date.now() }],
        }, {
          sessionId: randomUUID(), signal, maxRetries: 0, cacheRetention: oneShotCacheRetention(model),
          ...(level !== "off" && { reasoning: level }),
        });
        for await (const event of events) {
          signal.throwIfAborted();
          if (event.type === "text_delta") emit({ type: "delta", text: event.delta });
          if (event.type === "error") break;
          if (event.type === "done") {
            if (event.reason === "length") return { type: "error", code: "truncated" };
            if (event.reason !== "stop" || event.message.content.some((part) => part.type === "toolCall")) break;
            const text = event.message.content.filter((part) => part.type === "text").map((part) => part.text).join("").trim();
            if (text) return { type: "done", text };
            break;
          }
        }
        return { type: "error", code: "failed" };
      };
      try {
        // A provider can ignore the signal. Still end the response on deadline.
        const result = await Promise.race([generate(), aborted]).catch(() => null);
        if (!caller.aborted && stream.desiredSize !== null) {
          emit(result ?? { type: "error", code: signal.aborted ? "timeout" : "failed" });
        }
      } finally {
        cleanup();
        if (stream.desiredSize !== null) stream.close();
      }
    },
    cancel,
  });
  return new Response(body, { headers: {
    "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no",
  } });
}

import { serviceLifecycle } from "@pi-web-desktop/core/events/service-lifecycle";
import { answerProviderLogin, loginWithOAuth } from "@pi-web-desktop/pi-runtime/models/oauth";
import { invalidateModelsCache } from "@pi-web-desktop/pi-runtime/models/models-cache";
import { createModelRuntimeWithExtensions } from "@pi-web-desktop/pi-runtime/models/model-runtime";
import { errorMessage } from "@pi-web-desktop/contracts/errors";
import { hasAvailableModel, saveProviderDefaultAfterAuth } from "@pi-web-desktop/pi-runtime/models/provider-default-model";

type Params = { params: Promise<{ provider: string }> };

// POST /api/auth/login/[provider] — frontend sends redirect URL or auth code
export async function POST(req: Request, { params }: Params) {
  const { provider } = await params;
  const { token, code } = (await req.json()) as { token?: unknown; code?: unknown };
  if (typeof token !== "string" || !token || typeof code !== "string" || !code) {
    return Response.json({ error: "token and code required" }, { status: 400 });
  }

  const answer = answerProviderLogin(provider, token, code);
  if (answer === "not_found") {
    return Response.json({ error: "No pending login for token" }, { status: 404 });
  }
  if (answer === "provider_mismatch") {
    return Response.json({ error: "Token does not match provider" }, { status: 400 });
  }
  return Response.json({ ok: true, provider });
}

// GET /api/auth/login/[provider] — SSE stream for OAuth flow
export async function GET(req: Request, { params }: Params) {
  const { provider } = await params;
  const encoder = new TextEncoder();
  const disconnect = new AbortController();
  const signal = AbortSignal.any([req.signal, disconnect.signal, serviceLifecycle().signal]);
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: unknown) => {
        if (!disconnect.signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      try {
        signal.throwIfAborted();
        const runtime = await createModelRuntimeWithExtensions(signal);
        signal.throwIfAborted();
        if (!runtime.getProvider(provider)?.auth.oauth) {
          send({ type: "error", message: `Unknown provider: ${provider}` });
          return;
        }
        const hadModel = await hasAvailableModel(runtime);
        await loginWithOAuth(runtime, provider, signal, send);
        const defaultModel = await saveProviderDefaultAfterAuth(runtime, provider, hadModel);
        invalidateModelsCache();
        send({ type: "success", ...(defaultModel ? { defaultModel } : {}) });
      } catch (error) {
        const message = errorMessage(error);
        send(signal.aborted || message === "Login cancelled" ? { type: "cancelled" } : { type: "error", message });
      } finally {
        if (!disconnect.signal.aborted) controller.close();
      }
    },
    cancel() {
      disconnect.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}

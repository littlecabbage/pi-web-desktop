import { randomUUID } from "node:crypto";
import type { AuthPrompt } from "@earendil-works/pi-ai";
import { getAgentDir, SettingsManager, type ModelRuntime } from "@earendil-works/pi-coding-agent";

export type ProviderLoginEvent =
  | { type: "auth"; url: string; instructions: string | null; token: string }
  | { type: "device_code"; userCode: string; verificationUri: string; intervalSeconds: number | null; expiresInSeconds: number | null }
  | { type: "info"; message: string; links: { url: string; label: string | null }[] }
  | { type: "progress"; message: string }
  | { type: "prompt_request"; message: string; placeholder: string | null; token: string }
  | { type: "select_request"; message: string; options: Extract<AuthPrompt, { type: "select" }>["options"]; token: string };

interface PendingInput {
  provider: string;
  resolve: (code: string) => void;
  cancel: () => void;
}

// A POST can land in a different route bundle from the stream that started the login.
declare global {
  var __piLoginCallbacks: Map<string, PendingInput> | undefined;
}

export function answerProviderLogin(provider: string, token: string, code: string) {
  const input = globalThis.__piLoginCallbacks?.get(token);
  if (!input) return "not_found";
  if (input.provider !== provider) return "provider_mismatch";
  input.resolve(code);
  return "accepted";
}

/**
 * The options pi's TUI passes to `ModelRuntime.login()`. Sign in with ChatGPT
 * (the `openai` provider's OAuth) refuses to start without this installation's
 * device ID; pi creates it on first use and keeps it as `deviceId` in the
 * global settings.json, so the TUI and Pi Web sign in as the same host.
 * `flush()` waits for that first write.
 */
export function createLoginOptions(agentDir = getAgentDir()) {
  const settingsManager = SettingsManager.create(agentDir, agentDir);
  return {
    options: { getDeviceId: () => settingsManager.getOrCreateDeviceId() },
    flush: () => settingsManager.flush(),
  };
}

/** A login owns its prompts. Closing it must not cancel another login, even for the same provider. */
export async function loginWithOAuth(
  runtime: Pick<ModelRuntime, "login">,
  provider: string,
  signal: AbortSignal,
  emit: (event: ProviderLoginEvent) => void,
): Promise<void> {
  signal.throwIfAborted();
  const login = createLoginOptions();
  const registry = globalThis.__piLoginCallbacks ??= new Map<string, PendingInput>();
  const active = new Set<string>();
  let closed = false;

  function requestInput() {
    const token = `${provider}-${randomUUID()}`;
    const { promise, resolve, reject } = Promise.withResolvers<string>();
    // An auth URL can complete in the browser without ever asking for a manual code.
    void promise.catch(() => {});
    const release = () => {
      registry.delete(token);
      active.delete(token);
    };
    const cancel = () => {
      release();
      reject(new Error("Login cancelled"));
    };
    active.add(token);
    registry.set(token, { provider, resolve: (code) => { release(); resolve(code); }, cancel });
    return { token, promise, cancel };
  }
  let manual: ReturnType<typeof requestInput> | undefined;

  const close = () => {
    closed = true;
    for (const token of active) registry.get(token)?.cancel();
  };

  signal.addEventListener("abort", close, { once: true });
  try {
    await runtime.login(provider, "oauth", {
      signal,
      async prompt(prompt) {
        if (closed) throw new Error("Login cancelled");
        // The link and its paste box use the same token, even for an early answer.
        const request = prompt.type === "manual_code" && manual ? manual : requestInput();
        if (prompt.type === "manual_code") manual = undefined;
        if (prompt.signal?.aborted) {
          request.cancel();
          return request.promise;
        }
        // A browser redirect can win the race with a provider's paste prompt.
        prompt.signal?.addEventListener("abort", request.cancel, { once: true });
        try {
          const { token } = request;
          if (prompt.type === "select") {
            emit({ type: "select_request", message: prompt.message, options: prompt.options, token });
          } else {
            emit({ type: "prompt_request", message: prompt.message, placeholder: prompt.placeholder ?? null, token });
          }
          return await request.promise;
        } finally {
          prompt.signal?.removeEventListener("abort", request.cancel);
        }
      },
      notify(event) {
        // Extensions can still notify from timers after cancellation or completion.
        if (closed) return;
        if (event.type === "auth_url") {
          manual ??= requestInput();
          emit({ type: "auth", url: event.url, instructions: event.instructions ?? null, token: manual.token });
        } else if (event.type === "device_code") {
          emit({
            type: "device_code",
            userCode: event.userCode,
            verificationUri: event.verificationUri,
            intervalSeconds: event.intervalSeconds ?? null,
            expiresInSeconds: event.expiresInSeconds ?? null,
          });
        } else if (event.type === "info") {
          emit({
            type: "info",
            message: event.message,
            links: (event.links ?? []).map((link) => ({ url: link.url, label: link.label ?? null })),
          });
        } else {
          emit({ type: "progress", message: event.message });
        }
      },
    }, login.options);
    signal.throwIfAborted();
  } finally {
    signal.removeEventListener("abort", close);
    close();
    await login.flush();
  }
}

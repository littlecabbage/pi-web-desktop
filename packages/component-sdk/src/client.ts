export { readJsonBody, readJsonOrThrow } from "./fetch-json.ts";

/** An optional same-origin mount point supplied by the embedding page, e.g. /probe. */
export function apiPath(path: string): string {
  if (typeof window === "undefined" || !path.startsWith("/api/")) return path;
  const prefix = (window as Window & { piWebApiPrefix?: unknown }).piWebApiPrefix;
  return typeof prefix === "string" && /^(?:\/[a-zA-Z0-9_-]+)+$/.test(prefix) ? prefix + path : path;
}

/** Keep the original stream, status, transport errors and caller's signal. Never retry a write. */
export const apiFetch: typeof fetch = async (input, init) => {
  init?.signal?.throwIfAborted();
  return globalThis.fetch(typeof input === "string" ? apiPath(input) : input, init);
};

export function postJson(path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  return apiFetch(path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal,
  });
}

/** The session, terminal and file owners decide when to close and resubscribe. */
export function openEvents(path: string): EventSource {
  return new EventSource(apiPath(path));
}

/** A newline commits a record. A disconnected stream cannot supply a final unterminated record. */
export async function* readNdjson(body: ReadableStream<Uint8Array>, signal: AbortSignal): AsyncGenerator<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  let buffer = "";
  try {
    signal.throwIfAborted();
    while (true) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) {
        if ((buffer + decoder.decode()).trim()) throw new SyntaxError("Incomplete NDJSON record");
        return;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      for (const line of lines) {
        signal.throwIfAborted();
        yield JSON.parse(line);
      }
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}

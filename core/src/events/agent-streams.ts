/** Share live SSE streams across route modules so shutdown can close long-lived connections. */
const CLOSER_REGISTRY: symbol = Symbol.for("pi-web.agentEventStreamClosers");
export type StreamCloser = (closeController: boolean | "error") => void;
export const activeStreamClosers: Set<StreamCloser> =
  ((globalThis as Record<symbol, Set<StreamCloser>>)[CLOSER_REGISTRY] ??= new Set<StreamCloser>());

/** Close every live SSE stream (called on process shutdown signals). */
export function closeAllAgentEventStreams(): void {
  for (const close of [...activeStreamClosers]) {
    try { close("error"); } catch { /* stream already closed */ }
  }
}

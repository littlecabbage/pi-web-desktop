import { postJson } from "@pi-web-desktop/component-sdk/client";
import type { AgentReply } from "@pi-web-desktop/contracts/agent";
import { missingCwdFromBody } from "@pi-web-desktop/contracts/missing-cwd";

export class AgentCommandError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly accepted?: boolean,
    /** The session's folder, when the refusal is that it no longer exists (#1422). */
    public readonly missingCwd?: string,
  ) {
    super(message);
    this.name = "AgentCommandError";
  }
}

/**
 * A command refused for an extension's error that pi's runner already reported as an
 * `extension_error` event (a `user_bash` handler that threw): the page shows that event's
 * notice, so the refusal adds none.
 */
export { EXTENSION_REPORTED_CODE } from "@pi-web-desktop/contracts/agent";

export function isPromptRejectedError(error: unknown): error is AgentCommandError {
  return error instanceof AgentCommandError
    && error.code === "prompt_rejected"
    && error.accepted === false;
}

/**
 * GET /api/agent/[id] without the system prompt, for status reads: the usage read after each
 * reply and on every stream connect, the settle and reconcile polls. None of them shows the
 * prompt, and it is nearly all of the reply (context files, skills, tool notes: hundreds of KB
 * in a large project), fetched again after every model call (#1302).
 */
export function agentStatusUrl(sessionId: string): string {
  return `/api/agent/${encodeURIComponent(sessionId)}?systemPrompt=0`;
}

export async function sendAgentCommand<T = unknown>(
  sessionId: string,
  command: Record<string, unknown>,
  options?: { signal?: AbortSignal },
): Promise<T> {
  const res = await postJson(`/api/agent/${encodeURIComponent(sessionId)}`, command, options?.signal);
  let body: AgentReply<T> | null;
  try {
    body = await res.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    body = null;
  }
  if (res.ok && body?.success === true) return body.data as T;
  // A proxy can drop an acknowledgement or return an HTML 200. An unknown outcome
  // must reach reconciliation, never automatic replay or a fabricated success.
  const failure = body && !body.success ? body : undefined;
  throw new AgentCommandError(
    typeof failure?.error === "string" ? failure.error : `HTTP ${res.status}`,
    res.status,
    typeof failure?.code === "string" ? failure.code : undefined,
    typeof failure?.accepted === "boolean" ? failure.accepted : undefined,
    missingCwdFromBody(failure) ?? undefined,
  );
}

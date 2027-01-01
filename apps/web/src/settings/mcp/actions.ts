import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import type { McpActionResponse, McpScope, McpServerInfo, McpServerRef } from "@pi-web-desktop/contracts/api-types";
import type { McpImportFieldValue } from "@pi-web-desktop/mcp-import";
import {
  type FetchLike,
  requestMcpJson,
  jsonRequest,
  withinDeadline,
  isMcpResponse,
  type McpActionFailure,
} from "./mcp-request";

/** What the panel asks `POST /api/mcp` to do. */
export type McpActionRequest =
  | { action: "enable" | "disable" | "remove" | "sign-out"; scope: McpScope; name: string }
  | { action: "set-exposure"; scope: McpScope; name: string; exposure: NonNullable<McpServerInfo["exposure"]> }
  | { action: "set-in-project"; name: string; enabled: boolean }
  | { action: "set-enabled"; enabled: boolean; servers: McpServerRef[] }
  | { action: "undo"; token: string }
  | {
      action: "add";
      text: string;
      values: Record<string, McpImportFieldValue>;
      secretReferences?: Record<string, string>;
      server: number;
      name: string;
      scope: McpScope;
      rawPi: boolean;
      trustFolder?: boolean;
      confirmHostEnv?: string[];
    };

export type McpActionResult = { ok: true; data: McpActionResponse } | { ok: false; error: McpActionFailure };

/** How long a change may take; the panel's controls wait meanwhile, as the Code mode switch does. */
export const MCP_ACTION_TIMEOUT_MS = 15_000;

async function requestMcpAction(body: Record<string, unknown>, fetchImpl: FetchLike, signal: AbortSignal): Promise<McpActionResult> {
  return requestMcpJson("/api/mcp", jsonRequest("POST", body, signal), fetchImpl, (data) => (isMcpResponse(data) ? data as McpActionResponse : undefined));
}

/**
 * Sends a change to `POST /api/mcp`, whose answer is the overview after it.
 * `cwd` is the panel's project, sent only when the overview covers one (a
 * folder the route refused would refuse the change too, global ones
 * included). A change that times out may still land, so the caller reads the
 * overview again on any failure.
 */
export async function postMcpAction(
  request: McpActionRequest,
  cwd: string | null,
  fetchImpl: FetchLike = (input, init) => fetch(input, init),
  signal?: AbortSignal,
  timeoutMs: number = MCP_ACTION_TIMEOUT_MS,
): Promise<McpActionResult> {
  const body: Record<string, unknown> = { ...request, ...(cwd ? { cwd } : {}) };
  return withinDeadline<McpActionResult>(
    (deadlineSignal) => requestMcpAction(body, fetchImpl, deadlineSignal),
    () => ({ ok: false, error: { error: `POST /api/mcp did not answer within ${timeoutMs} ms`, timedOut: true } }),
    timeoutMs,
    signal,
  );
}

import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import type { McpServerRef, McpTestResponse, McpTestResult } from "@pi-web-desktop/contracts/api-types";
import { type FetchLike, requestMcpJson, jsonRequest, withinDeadline, type McpActionFailure } from "./mcp-request";

/**
 * How long the panel waits for a test: the route's 20 s deadline, as long
 * again in the queue behind another test of a server that runs a shell
 * command, the close it waits for, and a `!command`, which blocks the server's
 * clock for up to 10 s. The request is not aborted then, nor when the panel
 * closes: the route stops a test once every request waiting for it has gone,
 * and records nothing, so an aborted request would lose the result. A test
 * that outlasts the wait therefore still finishes on the server, and its
 * result shows at the next load; only closing the page stops it.
 */
export const MCP_TEST_TIMEOUT_MS = 60_000;

export type McpTestRequestResult = { ok: true; data: McpTestResponse } | { ok: false; error: McpActionFailure };

function isMcpTestResponse(value: unknown): value is McpTestResponse {
  if (value === null || typeof value !== "object") return false;
  const data = value as Partial<McpTestResponse>;
  const result = data.result as Partial<McpTestResult> | undefined;
  return typeof data.configKey === "string" && typeof data.name === "string" && (data.scope === "global" || data.scope === "project")
    && typeof result === "object" && result !== null && typeof result.state === "string" && Array.isArray(result.tools)
    && typeof result.testedAt === "number";
}

async function requestMcpTest(body: Record<string, unknown>, fetchImpl: FetchLike, signal: AbortSignal): Promise<McpTestRequestResult> {
  return requestMcpJson("/api/mcp/test", jsonRequest("POST", body, signal), fetchImpl, (data) => (isMcpTestResponse(data) ? data : undefined));
}

/**
 * Asks `POST /api/mcp/test` to connect one server, which the route reads from
 * its file. `cwd` is the panel's project, sent only when the listing covers
 * one, as for a change: a project server needs it, and a global stdio server
 * runs in it (else in the home folder). At `timeoutMs` it answers `timedOut`
 * and leaves the request running (`MCP_TEST_TIMEOUT_MS`); only `signal`
 * aborts it.
 */
export async function postMcpTest(
  server: McpServerRef,
  cwd: string | null,
  fetchImpl: FetchLike = (input, init) => fetch(input, init),
  signal?: AbortSignal,
  timeoutMs: number = MCP_TEST_TIMEOUT_MS,
): Promise<McpTestRequestResult> {
  const body: Record<string, unknown> = { scope: server.scope, name: server.name, ...(cwd ? { cwd } : {}) };
  return withinDeadline<McpTestRequestResult>(
    (deadlineSignal) => requestMcpTest(body, fetchImpl, deadlineSignal),
    () => ({ ok: false, error: { error: `POST /api/mcp/test did not answer within ${timeoutMs} ms`, timedOut: true } }),
    timeoutMs,
    signal,
    { abortAtDeadline: false },
  );
}

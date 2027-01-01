import type { McpErrorResponse, McpRefusalReason } from "@pi-web-desktop/contracts/mcp";
import {
  mcpEntryRefusal,
  resolveConnectableMcpEntry,
  validateMcpProject as validateProject,
  type McpConnectableEntry,
  type McpEntryRefusal,
} from "@pi-web-desktop/pi-runtime/mcp/entry";
import { getAllowedFileRoots } from "../../security/file-access.ts";
import { hasJsonContentType, isApiRequestAllowed } from "../../security/request-security.ts";

export * from "@pi-web-desktop/pi-runtime/mcp/entry";

export function validateMcpProject(value: unknown) {
  return validateProject(value, getAllowedFileRoots);
}

/** The HTTP answer that refuses a request: `{ error, reason, ...params }` with the status. */
export function mcpRefusalResponse(
  status: number,
  reason: McpRefusalReason,
  error: string,
  params: Omit<McpErrorResponse, "error" | "reason"> = {},
): Response {
  return Response.json({ error, reason, ...params } satisfies McpErrorResponse, { status });
}

/** The HTTP answer for a refusal one of this module's checks returned. */
export function mcpEntryRefusalResponse(refusal: McpEntryRefusal): Response {
  return Response.json(refusal.body, { status: refusal.status });
}

/**
 * Reads `{ scope, name, cwd? }` from a JSON POST and the entry it names, in
 * the order a refusal is most useful: origin (403 `request-denied`), JSON
 * (415, 400 `invalid-request`), the cwd (`cwd-*`; required for a project
 * entry), MCP off (409 `mcp-off`: `PI_WEB_DISABLE_MCP`, or SDK modules that
 * cannot load; `-builtin:mcp` does not count, an explicit action still
 * works), the project's trust, then the entry: its file's problems, missing
 * (`server-missing`), not an object, refused by the SDK's validator
 * (`server-invalid`), or referencing PI_WEB_PASSWORD (`web-password`).
 */
export async function readConnectableMcpEntry(req: Request): Promise<McpConnectableEntry | McpEntryRefusal> {
  if (!isApiRequestAllowed(req)) return mcpEntryRefusal(403, "request-denied", "Untrusted API request");
  if (!hasJsonContentType(req)) return mcpEntryRefusal(415, "content-type", "Content-Type must be application/json");
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return mcpEntryRefusal(400, "invalid-request", "Invalid JSON body");
  }
  return resolveConnectableMcpEntry(body, getAllowedFileRoots);
}

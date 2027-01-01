import { serviceLifecycle } from "@pi-web-desktop/core/events/service-lifecycle";
import type { McpErrorResponse, McpTestResponse } from "@pi-web-desktop/contracts/api-types";
import { isMcpEntryRefusal, mcpEntryRefusalResponse, readConnectableMcpEntry } from "../../services/mcp/mcp-entry-request.ts";
import { testMcpServer } from "@pi-web-desktop/pi-runtime/mcp/connection-test";
import { errorMessage } from "@pi-web-desktop/contracts/errors";

// Settings › MCP's Test (ADR 0006): connects one server of the global
// `mcp.json` or the panel's project `.pi/mcp.json` once, outside any session,
// and answers with what it found (`runtime/pi/src/mcp/connection-test.ts`). It starts a process or
// contacts a URL, and may run a `!command` value, so it re-checks everything
// a session's start would (`readConnectableMcpEntry()`, shared with sign-in):
// MCP is not off, the entry is read from its file (never a config from the
// browser) and valid, it does not reference PI_WEB_PASSWORD, and a project
// entry's folder is allowed and trusted. A global stdio server runs in the
// panel's project when it has one (checked like any cwd), else in the home
// folder, which the answer names.

// POST /api/mcp/test body: { scope, name, cwd? }
// `cwd` is the panel's project: required for a project server, and the
// folder a global stdio server runs in.
export async function POST(req: Request) {
  const entry = await readConnectableMcpEntry(req);
  if (isMcpEntryRefusal(entry)) return mcpEntryRefusalResponse(entry);
  const { scope, name, sourcePath, configKey, config, cwd, internals } = entry;
  try {
    const result = await testMcpServer({ scope, name, sourcePath, configKey, config, cwd }, internals, { signal: AbortSignal.any([req.signal, serviceLifecycle().signal]) });
    return Response.json({ scope, name, configKey, result } satisfies McpTestResponse);
  } catch (error) {
    return Response.json({ error: errorMessage(error), reason: "internal" } satisfies McpErrorResponse, { status: 500 });
  }
}

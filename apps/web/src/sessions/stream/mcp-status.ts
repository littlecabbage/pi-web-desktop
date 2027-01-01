import type { McpSessionState } from "@pi-web-desktop/contracts/api-types";
import type { MessageKey } from "@pi-web-desktop/i18n/types";

/** The state word of a session's report in the Status row, when the entry's state came from elsewhere. */
export const MCP_SESSION_STATE_KEYS: Record<McpSessionState, MessageKey> = {
  connecting: "mcp.session.state.connecting",
  connected: "mcp.session.state.connected",
  "needs-auth": "mcp.session.state.needs-auth",
  failed: "mcp.session.state.failed",
  disconnected: "mcp.session.state.disconnected",
  conflict: "mcp.session.state.conflict",
  "not-trusted": "mcp.session.state.not-trusted",
};

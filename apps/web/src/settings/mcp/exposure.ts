import type { McpServerInfo } from "@pi-web-desktop/contracts/api-types";
import type { MessageKey } from "@pi-web-desktop/i18n/types";

/** How a validated entry's tools reach the model (the SDK's `exposure`, `codemode` by default). */
export const MCP_EXPOSURE_KEYS: Record<NonNullable<McpServerInfo["exposure"]>, MessageKey> = {
  codemode: "mcp.exposure.codemode",
  deferred: "mcp.exposure.deferred",
  direct: "mcp.exposure.direct",
  hidden: "mcp.exposure.hidden",
};

/**
 * The exposures a server's Tools row offers, in the order the SDK lists them:
 * the default first, then cheaper to dearer for the model's context, then
 * none at all. An entry still holding the old `codemode-deferred` reads as
 * `codemode` (GET reports the validator's copy), which is what it now means.
 */
export const MCP_EXPOSURE_OPTIONS: readonly NonNullable<McpServerInfo["exposure"]>[] = [
  "codemode",
  "deferred",
  "direct",
  "hidden",
];

/** The same, as a tag beside one tested tool whose `toolExposure` differs from its server's. */
export const MCP_EXPOSURE_SHORT_KEYS: Record<NonNullable<McpServerInfo["exposure"]>, MessageKey> = {
  codemode: "mcp.exposureShort.codemode",
  deferred: "mcp.exposureShort.deferred",
  direct: "mcp.exposureShort.direct",
  hidden: "mcp.exposureShort.hidden",
};

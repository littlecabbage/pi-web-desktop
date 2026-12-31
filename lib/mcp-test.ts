import {
  connectForTest as connect,
  openTestConnection as open,
  testMcpServer as testServer,
  type McpTestInternals,
  type McpTestOptions,
  type McpTestTarget,
} from "@pi-web-desktop/pi-runtime/mcp/test";
import { getModelRuntimeWithExtensions } from "./model-runtime";

export * from "@pi-web-desktop/pi-runtime/mcp/test";

// The shared model runtime tracks providers registered by user extensions.
// Bind its loader without reading credentials or instantiating the runtime.
export function testMcpServer(target: McpTestTarget, internals: McpTestInternals, options: McpTestOptions = {}) {
  return testServer(target, internals, { loadModelRuntime: getModelRuntimeWithExtensions, ...options });
}

export function connectForTest(
  target: McpTestTarget,
  internals: McpTestInternals,
  signal: AbortSignal,
  options: Parameters<typeof connect>[3] = {},
) {
  return connect(target, internals, signal, { loadModelRuntime: getModelRuntimeWithExtensions, ...options });
}

export function openTestConnection(
  target: McpTestTarget,
  internals: McpTestInternals,
  options: Parameters<typeof open>[2] = {},
) {
  return open(target, internals, { loadModelRuntime: getModelRuntimeWithExtensions, ...options });
}

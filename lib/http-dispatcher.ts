import { EventEmitter } from "node:events";
import * as undici from "undici";
import {
  DEFAULT_HTTP_IDLE_TIMEOUT_MS, defaultAgentDir, parseHttpIdleTimeoutMs, parseHttpProxy,
  readHttpIdleTimeoutMs, readSettingsFile, resolveHttpProxies,
} from "@pi-web-desktop/core/config/http-settings";

export { DEFAULT_HTTP_IDLE_TIMEOUT_MS, defaultAgentDir, parseHttpProxy, readHttpIdleTimeoutMs, resolveHttpProxies };

type DispatcherGlobal = typeof globalThis & {
  __piWebHttpDispatcher?: {
    dispatcher: undici.EnvHttpProxyAgent;
    timeoutMs: number;
    httpProxy?: string;
    httpsProxy?: string;
  };
};

const dispatcherGlobal = globalThis as DispatcherGlobal;
const originalGlobalFetch = globalThis.fetch;
const ignoreUndiciDispatcherError = (): void => {};

// Undici can emit an internal Client error while terminating a response body.
// The body stream still rejects; this prevents the EventEmitter error from
// terminating the service process first.
function withUndiciErrorListener<T extends undici.Dispatcher>(dispatcher: T): T {
  if (dispatcher instanceof EventEmitter) {
    EventEmitter.prototype.on.call(dispatcher, "error", ignoreUndiciDispatcherError);
  }
  return dispatcher;
}

function createUndiciClient(origin: string | URL, options: object): undici.Dispatcher {
  return withUndiciErrorListener(
    new undici.Client(origin, options as undici.Client.Options),
  );
}

function createUndiciOriginDispatcher(origin: string | URL, options: object): undici.Dispatcher {
  const dispatcherOptions = options as undici.Pool.Options;
  if (dispatcherOptions.connections === 1) {
    return createUndiciClient(origin, dispatcherOptions);
  }

  return withUndiciErrorListener(
    new undici.Pool(origin, {
      ...dispatcherOptions,
      factory: createUndiciClient,
    }),
  );
}

export function configureHttpDispatcherFromSettings(agentDir: string = defaultAgentDir()): void {
  const settings = readSettingsFile(agentDir);
  configureHttpDispatcher(
    parseHttpIdleTimeoutMs(settings.httpIdleTimeoutMs),
    parseHttpProxy(settings.httpProxy),
  );
}

export function configureHttpDispatcher(
  timeoutMs: number = DEFAULT_HTTP_IDLE_TIMEOUT_MS,
  proxyUrl?: string,
): void {
  if (dispatcherGlobal.__piWebHttpDispatcher) return;

  const normalizedTimeoutMs = parseHttpIdleTimeoutMs(timeoutMs);
  if (normalizedTimeoutMs === undefined) {
    throw new Error(`Invalid HTTP idle timeout: ${String(timeoutMs)}`);
  }
  installHttpDispatcher(normalizedTimeoutMs, proxyUrl);
}

/** A replacement dispatcher inherits the timeout chosen at startup. */
export function setHttpProxy(proxyUrl: string | undefined): void {
  const proxy = parseHttpProxy(proxyUrl);
  if (proxy === undefined && proxyUrl?.trim()) throw new Error("Invalid proxy URL");
  const timeoutMs = dispatcherGlobal.__piWebHttpDispatcher?.timeoutMs
    ?? readHttpIdleTimeoutMs()
    ?? DEFAULT_HTTP_IDLE_TIMEOUT_MS;
  installHttpDispatcher(timeoutMs, proxy);
}

function installHttpDispatcher(normalizedTimeoutMs: number, proxyUrl?: string): void {
  const { httpProxy, httpsProxy } = resolveHttpProxies(proxyUrl);
  const previous = dispatcherGlobal.__piWebHttpDispatcher;
  if (previous && previous.httpProxy === httpProxy && previous.httpsProxy === httpsProxy) return;

  const dispatcher = withUndiciErrorListener(
    new undici.EnvHttpProxyAgent({
      httpProxy,
      httpsProxy,
      allowH2: false,
      // Reach an http:// origin through a CONNECT tunnel, as the pi SDK's own
      // dispatcher does. A forwarded request is carried by a client that keeps
      // undici's own 300 s bodyTimeout, so `httpIdleTimeoutMs` would not apply
      // and a provider stream that stalls cannot be cut at the configured time.
      proxyTunnel: true,
      bodyTimeout: normalizedTimeoutMs,
      // Node's 250 ms default can terminate valid connection attempts on
      // high-latency routes; the pi CLI's dispatcher waits two seconds here.
      connect: { autoSelectFamilyAttemptTimeout: 2_000 },
      headersTimeout: normalizedTimeoutMs,
      clientFactory: createUndiciClient,
      factory: createUndiciOriginDispatcher,
    }),
  );
  undici.setGlobalDispatcher(dispatcher);

  // Keep fetch and the dispatcher on the same undici implementation. Preserve
  // an intentional fetch override installed after this module was loaded.
  if (!previous && globalThis.fetch === originalGlobalFetch) {
    undici.install?.();
  }
  dispatcherGlobal.__piWebHttpDispatcher = { dispatcher, timeoutMs: normalizedTimeoutMs, httpProxy, httpsProxy };

  // close() drains active responses. New fetches already use the new dispatcher.
  previous?.dispatcher.close().catch((error) => console.warn("Failed to close the previous HTTP dispatcher", error));
}

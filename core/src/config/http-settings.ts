import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readRegularFileText } from "./regular-file.ts";
import { runtimeHome } from "./runtime-home.ts";

export const DEFAULT_HTTP_IDLE_TIMEOUT_MS = 300_000;

export function parseHttpIdleTimeoutMs(value: unknown): number | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.toLowerCase() === "disabled") return 0;
    if (trimmed.length === 0) return undefined;
    return parseHttpIdleTimeoutMs(Number(trimmed));
  }

  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return undefined;
  }
  return Math.floor(value);
}

export function parseHttpProxy(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") {
      // Undici's HTTP proxy client takes an origin.
      if (url.pathname !== "/" || url.search || url.hash) return undefined;
    } else if ((url.protocol !== "socks5:" && url.protocol !== "socks:") || !url.hostname) {
      return undefined;
    }
    decodeURIComponent(url.username);
    decodeURIComponent(url.password);
    return value.trim();
  } catch {
    return undefined;
  }
}

/**
 * The agent directory pi keeps its global `settings.json` in, resolved as pi's
 * `getAgentDir()` resolves it. It is resolved here instead of through the SDK
 * because this module runs in Next.js instrumentation: importing the SDK there
 * costs about a second of startup time, while `undici` costs a tenth of one.
 */
export function defaultAgentDir(): string {
  let configured = process.env.PI_CODING_AGENT_DIR;
  if (!configured) return join(runtimeHome(), ".pi", "agent");

  // pi's normalizePath(): Git Bash, MSYS, Cygwin and WSL drive paths on
  // Windows, then `~`, then file: URLs. The value is not trimmed.
  if (process.platform === "win32") configured = windowsShellPath(configured);
  if (configured === "~") return runtimeHome();
  if (configured.startsWith("~/") || (process.platform === "win32" && configured.startsWith("~\\"))) {
    return join(runtimeHome(), configured.slice(2));
  }
  if (/^file:\/\//.test(configured)) return fileURLToPath(configured);
  return configured;
}

/** pi's normalizeWindowsShellPath(): `/c/x`, `/mnt/c/x`, `/cygdrive/c/x` to `C:\x`. */
function windowsShellPath(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return path;
  const match = path.match(/^\/(?:mnt\/|cygdrive\/)?([a-z])(?:\/(.*))?$/i);
  if (!match) return path;
  return `${match[1].toUpperCase()}:\\${match[2]?.replaceAll("/", "\\") ?? ""}`;
}

export function readSettingsFile(agentDir: string): Record<string, unknown> {
  try {
    const text = readRegularFileText(join(agentDir, "settings.json"));
    if (!text) return {};
    const settings = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
    return settings && typeof settings === "object" ? settings : {};
  } catch {
    return {};
  }
}

/**
 * The global `httpIdleTimeoutMs`, read the way the pi CLI reads it, so a Web UI
 * session gets the HTTP idle timeout the user configured instead of the
 * built-in default. Only the global file counts: the dispatcher is configured
 * once at startup, before any project is selected, so a project's
 * `.pi/settings.json` cannot apply here.
 *
 * A missing file, a file that does not parse, an absent key, or a value the CLI
 * would reject yields `undefined`, which leaves `configureHttpDispatcher`'s own
 * default in place.
 */
export function readHttpIdleTimeoutMs(agentDir: string = defaultAgentDir()): number | undefined {
  return parseHttpIdleTimeoutMs(readSettingsFile(agentDir).httpIdleTimeoutMs);
}

function proxyForProtocol(variable: "http_proxy" | "https_proxy", proxyUrl?: string) {
  const upper = variable.toUpperCase();
  const lowerValue = process.env[variable];
  const envValue = lowerValue ?? process.env[upper];
  if (envValue === undefined) return { url: proxyUrl, source: "settings" };
  // Windows' environment is case-insensitive; use its conventional uppercase label.
  const source = lowerValue !== undefined && process.platform !== "win32" ? variable : upper;
  return { url: envValue, source };
}

export function resolveHttpProxies(proxyUrl?: string) {
  const http = proxyForProtocol("http_proxy", proxyUrl);
  const https = proxyForProtocol("https_proxy", proxyUrl);
  const httpSource = http.url ? http.source : "direct";
  // EnvHttpProxyAgent falls back to its HTTP agent when the HTTPS URL is empty.
  return {
    httpProxy: http.url,
    httpsProxy: https.url,
    sources: { http: httpSource, https: https.url ? https.source : httpSource },
  };
}

import { existsSync } from "node:fs";
import type { HttpProxySettingsResponse } from "@pi-web-desktop/contracts/api-types";
import { getGlobalSettingsPath, readGlobalSettings, updateGlobalSettings } from "@pi-web-desktop/pi-runtime/tools/global-settings-file";
import { parseHttpProxy, resolveHttpProxies, setHttpProxy } from "../../http/http-dispatcher.ts";
import { hasJsonContentType, isApiRequestAllowed } from "../../security/request-security.ts";

function proxyResponse(proxyUrl: string | undefined) {
  const url = proxyUrl ? new URL(proxyUrl) : undefined;
  return Response.json({
    enabled: !!url,
    // Display only: the saved URL may include proxy credentials.
    displayAddress: url ? `${url.protocol}//${url.host}` : null,
    sources: resolveHttpProxies(proxyUrl).sources,
  } satisfies HttpProxySettingsResponse, { headers: { "Cache-Control": "no-store" } });
}

function errorResponse(error: unknown) {
  const message = error instanceof SyntaxError ? "Invalid JSON in global settings.json"
    : error instanceof Error ? error.message : String(error);
  return Response.json({ error: message }, { status: 500 });
}

export async function GET() {
  try {
    const proxyUrl = await readGlobalSettings(getGlobalSettingsPath(), (settings) => parseHttpProxy(settings.httpProxy));
    return proxyResponse(proxyUrl);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(req: Request) {
  if (!isApiRequestAllowed(req)) {
    return Response.json({ error: "Untrusted API request" }, { status: 403 });
  }
  if (!hasJsonContentType(req)) {
    return Response.json({ error: "Content-Type must be application/json" }, { status: 415 });
  }
  let body: { enabled?: unknown; httpProxy?: unknown } | null;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (typeof body?.enabled !== "boolean") {
    return Response.json({ error: "enabled must be a boolean" }, { status: 400 });
  }
  const proxyUrl = body.enabled ? parseHttpProxy(body.httpProxy) : undefined;
  if (body.enabled && !proxyUrl) {
    const missing = body.httpProxy == null || (typeof body.httpProxy === "string" && !body.httpProxy.trim());
    return Response.json(missing
      ? { reason: "proxy-required", error: "A proxy URL is required" }
      : { reason: "invalid-proxy", error: "Invalid proxy URL" }, { status: 400 });
  }
  try {
    const settingsPath = getGlobalSettingsPath();
    if (proxyUrl || existsSync(settingsPath)) {
      await updateGlobalSettings(settingsPath, (settings) => {
        if (proxyUrl) settings.httpProxy = proxyUrl;
        else delete settings.httpProxy;
      });
    }
    // Apply the latest saved value under the read lock, including a concurrent save.
    return await readGlobalSettings(settingsPath, (settings) => {
      const savedProxy = parseHttpProxy(settings.httpProxy);
      setHttpProxy(savedProxy);
      return proxyResponse(savedProxy);
    });
  } catch (error) {
    return errorResponse(error);
  }
}

import type { EndpointContext } from "@pi-web-desktop/component-sdk/server";
import { serverComponents } from "./manifest.generated.ts";
import { componentHost } from "./server.ts";

function unavailable(status: number) {
  return Response.json({ error: "Component unavailable" }, { status, headers: { "Cache-Control": "no-store" } });
}

// Only existing host routes can bind an endpoint. They choose which services
// the handler receives. Neither URL nor service selection comes from the body.
export async function componentEndpoint(
  name: string, request: Request, services: (signal: AbortSignal) => Omit<EndpointContext, "signal">,
) {
  const entry = serverComponents.find(item => item.endpoint === name);
  if (!entry?.loadEndpoint) return unavailable(404);
  let signal: AbortSignal;
  try {
    signal = componentHost().endpointSignal({ id: entry.id, protocol: entry.protocol, capability: "endpoint" }, request.signal);
  } catch {
    return unavailable(403);
  }
  try {
    signal.throwIfAborted();
    const handler = await entry.loadEndpoint();
    signal.throwIfAborted();
    const response = await handler(request, { ...services(signal), signal });
    if (!signal.aborted) return response;
    await response.body?.cancel().catch(() => {});
    return unavailable(409);
  } catch {
    return unavailable(signal.aborted ? 409 : 500);
  }
}

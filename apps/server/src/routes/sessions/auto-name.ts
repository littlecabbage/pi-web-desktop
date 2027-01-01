import { componentEndpoint } from "../../component-host/endpoint.ts";
import { openSessionText } from "../../component-host/session-text.ts";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return componentEndpoint("session-name", request, signal => ({
    openSessionText: model => openSessionText(id, signal, model),
  }));
}

import { componentEndpoint } from "@/lib/component-host/endpoint";
import { openSessionText } from "@/lib/component-host/session-text";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return componentEndpoint("session-name", request, signal => ({
    openSessionText: model => openSessionText(id, signal, model),
  }));
}

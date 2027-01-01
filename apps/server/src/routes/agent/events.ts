import { createAgentEventStream } from "../../services/agent/agent-event-stream.ts";
import { agentSessions } from "../../services/agent/agent-sessions.ts";
import type { AgentWireEvent } from "@pi-web-desktop/session-content/agent-events";
import { isValidLivenessHolder } from "@pi-web-desktop/core/sessions/session-liveness";
import { describeStreamClient } from "../../http/stream-client.ts";

// GET /api/agent/[id]/events?holder=<page id> - SSE stream of agent events. The holder, the
// request's reported address and its browser label only label the stream for the debug panel: the
// page's lease renewals keep the session alive, never the stream (#1283). &outputDeltas=1: a running
// tool's output comes as its changes (packages/session-content/src/tool-output-delta.ts). &deferImages=1: a message's
// images come without their data (packages/session-content/src/live-images.ts).
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const query = new URL(req.url).searchParams;
  const holderParam = query.get("holder");
  const holder = isValidLivenessHolder(holderParam) ? holderParam : null;

  const subscription = await agentSessions.subscribe(id, req.signal);
  if (subscription.kind === "cancelled") return new Response(null, { status: 204 });
  if (subscription.kind === "missing") return new Response("Session not found", { status: 404 });
  if (subscription.kind === "ended") {
    const ended: AgentWireEvent = { type: "session_ended", sessionId: id };
    return new Response(`data: ${JSON.stringify(ended)}\n\n`, { headers: SSE_HEADERS });
  }

  const sessionPromise = subscription.source;
  const outputDeltas = query.get("outputDeltas") === "1";
  const stream = createAgentEventStream(req, id, sessionPromise, { holder, ...describeStreamClient(req.headers) }, { outputDeltas, deferImages: query.get("deferImages") === "1" });

  return new Response(stream, { headers: SSE_HEADERS });
}

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

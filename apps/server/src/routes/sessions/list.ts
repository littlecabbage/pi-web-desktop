import { sessionCatalog } from "@pi-web-desktop/pi-runtime/sessions/session-reader";
import {
  getAwaitingInputRpcSessionIds,
  getCompletionNotificationSuppressedRpcSessionIds,
  getRpcSessionInfos,
  getRunningRpcSessionIds,
  withSubagentDisplayStatus,
} from "../../services/agent/rpc-manager.ts";
import { startServerPerf } from "../../services/perf.ts";

export async function GET(req: Request) {
  const perf = startServerPerf("GET /api/sessions");
  try {
    const searchParams = new URL(req.url).searchParams;
    const force = searchParams.get("force") === "1";
    // `summary=1` serves header/stat metadata so the sidebar can paint without
    // waiting for every session transcript to be parsed.
    const summary = searchParams.get("summary") === "1";
    perf?.span("start");
    const { sessions, sessionListVersion } = await sessionCatalog.list({ summary, force }, getRpcSessionInfos);
    perf?.span("scan+projects");
    const response = Response.json({
      sessions: withSubagentDisplayStatus(sessions),
      sessionListVersion,
      runningSessionIds: getRunningRpcSessionIds(),
      awaitingInputSessionIds: getAwaitingInputRpcSessionIds(),
      completionNotificationSuppressedSessionIds: getCompletionNotificationSuppressedRpcSessionIds(),
    }, { headers: { "Cache-Control": "no-store" } });
    return perf?.attach(response) ?? response;
  } catch (error) {
    return Response.json(
      { error: String(error) },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

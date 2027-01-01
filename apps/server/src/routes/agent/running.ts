import { getSessionListVersion } from "@pi-web-desktop/pi-runtime/sessions/session-reader";
import { sessionActivity } from "../../services/agent/agent-sessions.ts";
import { getSessionUiStateRevision } from "../../services/sessions/session-ui-state.ts";

// GET /api/agent/running - Lightweight snapshot for visible-tab polling.
// sessionUiStateRevision (null when unreadable) tells the sidebar its pins and
// archive changed elsewhere; it costs one stat while the file is unchanged.
// subagentsActiveSessionIds: sessions whose subagents can still start a run
// there, so the sidebar announces their completion only after the last one.
// serverNow: this server's clock, which stamps reads (`readAt`); a browser
// dates its unread markers on it (apps/web/src/sessions/catalog/unread-markers.ts), never on its own.
export async function GET() {
  return Response.json(
    {
      sessionListVersion: getSessionListVersion(),
      ...sessionActivity(),
      sessionUiStateRevision: getSessionUiStateRevision(),
      serverNow: Date.now(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

import { buildDebugSnapshot } from "../../services/agent/debug-snapshot.ts";

// The registries it reads live in this Node process.

const MAX_SESSION_ID_LENGTH = 512;

// GET /api/agent/debug?session=<id> - The debug panel's server view: the global layer and the
// selected session's detail in one request, since over HTTP/1.1 each request competes for the
// browser's six connections. Reads only (apps/server/src/services/agent/debug-snapshot.ts): never starts a wrapper, opens
// a stream or moves an idle timer.
export async function GET(req: Request) {
  const requested = new URL(req.url).searchParams.get("session");
  const sessionId = requested && requested.length <= MAX_SESSION_ID_LENGTH ? requested : null;
  return Response.json(buildDebugSnapshot(sessionId), { headers: { "Cache-Control": "no-store" } });
}

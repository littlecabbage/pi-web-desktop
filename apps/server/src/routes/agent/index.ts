import { route } from "../../http/routes.ts";
import * as bashOutput from "./bash-output.ts";
import * as events from "./events.ts";
import * as lease from "./lease.ts";
import * as command from "./command.ts";
import * as debug from "./debug.ts";
import * as newSession from "./new.ts";
import * as running from "./running.ts";

export const agentRoutes = [
  route("/api/agent/[id]/bash-output", bashOutput),
  route("/api/agent/[id]/events", events),
  route("/api/agent/[id]/lease", lease),
  route("/api/agent/[id]", command),
  route("/api/agent/debug", debug),
  route("/api/agent/new", newSession),
  route("/api/agent/running", running),
];

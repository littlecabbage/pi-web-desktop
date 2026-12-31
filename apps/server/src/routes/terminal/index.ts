import { route } from "../../http/routes.ts";
import * as terminal from "./terminal.ts";
import * as events from "./events.ts";
import * as create from "./create.ts";

export const terminalRoutes = [
  route("/api/terminal/[id]", terminal),
  route("/api/terminal/events", events),
  route("/api/terminal", create),
];

import { route } from "../../http/routes.ts";
import * as runtime from "./runtime.ts";
import * as profiles from "./profiles.ts";
import * as settings from "./settings.ts";

export const subagentsRoutes = [
  route("/api/subagents/[id]", runtime),
  route("/api/subagents/profiles", profiles),
  route("/api/subagents/settings", settings),
];

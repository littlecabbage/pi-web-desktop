import { route } from "../../http/routes.ts";
import * as plugins from "./plugins.ts";
import * as check from "./check.ts";
import * as webPlugins from "./web-plugins.ts";

export const extensionsRoutes = [
  route("/api/plugins", plugins),
  route("/api/plugins/check", check),
  route("/api/web-plugins", webPlugins),
];

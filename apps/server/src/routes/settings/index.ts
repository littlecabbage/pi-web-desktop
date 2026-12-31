import { route } from "../../http/routes.ts";
import * as appUpdate from "./app-update.ts";
import * as httpProxy from "./http-proxy.ts";
import * as keybindings from "./keybindings.ts";
import * as notices from "./notices.ts";
import * as pushConfig from "./push-config.ts";
import * as pushSubscription from "./push-subscription.ts";
import * as queueModes from "./queue-modes.ts";
import * as tools from "./tools.ts";
import * as projectTrust from "./project-trust.ts";

export const settingsRoutes = [
  route("/api/app-update", appUpdate),
  route("/api/http-proxy", httpProxy),
  route("/api/keybindings", keybindings),
  route("/api/notices", notices),
  route("/api/push/config", pushConfig),
  route("/api/push/subscribe", pushSubscription),
  route("/api/queue-modes", queueModes),
  route("/api/tools/settings", tools),
  route("/api/project-trust", projectTrust),
];

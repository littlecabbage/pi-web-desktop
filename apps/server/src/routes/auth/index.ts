import { route } from "../../http/routes.ts";
import * as apiKey from "./api-key.ts";
import * as login from "./login.ts";
import * as logout from "./logout.ts";
import * as providers from "./providers.ts";

export const authRoutes = [
  route("/api/auth/api-key/[provider]", apiKey),
  route("/api/auth/login/[provider]", login),
  route("/api/auth/logout/[provider]", logout),
  route("/api/auth/providers", providers),
];

import { route } from "../../http/routes.ts";
import * as overview from "./overview.ts";
import * as signIn from "./sign-in.ts";
import * as flow from "./flow.ts";
import * as test from "./test.ts";

export const mcpRoutes = [
  route("/api/mcp", overview),
  route("/api/mcp/sign-in", signIn),
  route("/api/mcp/sign-in/[flowId]", flow),
  route("/api/mcp/test", test),
];

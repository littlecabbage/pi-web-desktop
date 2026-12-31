import { route } from "../../http/routes.ts";
import * as status from "./status.ts";
import * as diff from "./diff.ts";
import * as history from "./history.ts";

export const gitRoutes = [
  route("/api/git/status", status),
  route("/api/git/diff", diff),
  route("/api/git/log", history),
];

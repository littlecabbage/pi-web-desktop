import { route } from "../../http/routes.ts";
import * as browse from "./browse.ts";
import * as validate from "./validate.ts";
import * as defaultCwd from "./default-cwd.ts";
import * as home from "./home.ts";
import * as openInExplorer from "./open-in-explorer.ts";
import * as starterProject from "./starter-project.ts";
import * as worktrees from "./worktrees.ts";

export const projectRoutes = [
  route("/api/cwd/browse", browse),
  route("/api/cwd/validate", validate),
  route("/api/default-cwd", defaultCwd),
  route("/api/home", home),
  route("/api/open-in-explorer", openInExplorer),
  route("/api/starter-project", starterProject),
  route("/api/worktrees", worktrees),
];

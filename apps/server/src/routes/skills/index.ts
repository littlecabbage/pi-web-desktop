import { route } from "../../http/routes.ts";
import * as list from "./list.ts";
import * as check from "./check.ts";
import * as content from "./content.ts";
import * as install from "./install.ts";
import * as search from "./search.ts";
import * as update from "./update.ts";

export const skillsRoutes = [
  route("/api/skills", list),
  route("/api/skills/check", check),
  route("/api/skills/content", content),
  route("/api/skills/install", install),
  route("/api/skills/search", search),
  route("/api/skills/update", update),
];

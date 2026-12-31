import { route } from "../../http/routes.ts";
import * as context from "./context.ts";
import * as thinking from "./thinking.ts";
import * as toolResultImage from "./tool-result-image.ts";
import * as userImage from "./user-image.ts";
import * as exportSession from "./export.ts";
import * as fork from "./fork.ts";
import * as detail from "./detail.ts";
import * as state from "./state.ts";
import * as deleteSessions from "./delete.ts";
import * as list from "./list.ts";
import * as search from "./search.ts";
import * as stats from "./stats.ts";
import * as uiState from "./ui-state.ts";

type AutoName = (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;

export function sessionRoutes(autoName?: AutoName) {
  return [
    route("/api/sessions/[id]/context", context),
    route("/api/sessions/[id]/entries/[entryId]/thinking", thinking),
    route("/api/sessions/[id]/entries/[entryId]/tool-result-image", toolResultImage),
    route("/api/sessions/[id]/entries/[entryId]/user-image", userImage),
    route("/api/sessions/[id]/export", exportSession),
    route("/api/sessions/[id]/fork", fork),
    route("/api/sessions/[id]", detail),
    route("/api/sessions/[id]/state", state),
    route("/api/sessions/delete", deleteSessions),
    route("/api/sessions", list),
    route("/api/sessions/search", search),
    route("/api/sessions/stats", stats),
    route("/api/sessions/ui-state", uiState),
    ...(autoName ? [route("/api/sessions/[id]/auto-name", { POST: autoName })] : []),
  ];
}

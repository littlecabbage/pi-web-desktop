import { readGitLog } from "@pi-web-desktop/core/git/log";
import { gitReadScope } from "@/lib/git-queries";
import { route } from "../../http/routes.ts";

export const history = route("/api/git/log", {
  async GET(request) {
    const { searchParams } = new URL(request.url);
    const { body, status } = await readGitLog({
      cwd: searchParams.get("cwd"),
      limit: searchParams.get("limit"),
    }, gitReadScope, request.signal);
    return Response.json(body, { status });
  },
});

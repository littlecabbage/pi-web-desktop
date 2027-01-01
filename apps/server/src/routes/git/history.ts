import { readGitLog } from "@pi-web-desktop/core/git/log";
import { errorMessage } from "@pi-web-desktop/contracts/errors";
import { gitReadScope } from "../../services/files/git-queries.ts";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const { body, status } = await readGitLog({
      cwd: searchParams.get("cwd"),
      limit: searchParams.get("limit"),
    }, gitReadScope, request.signal);
    return Response.json(body, { status });
  } catch (error) {
    return Response.json({ error: errorMessage(error) }, { status: 500 });
  }
}

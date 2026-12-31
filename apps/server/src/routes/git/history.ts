import { readGitLog } from "@pi-web-desktop/core/git/log";
import { errorMessage } from "@/lib/errors";
import { gitReadScope } from "@/lib/git-queries";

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
